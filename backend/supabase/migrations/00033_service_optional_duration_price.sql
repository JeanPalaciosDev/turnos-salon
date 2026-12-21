-- Migración 00033 — Duración y precio opcionales en los servicios
--
-- Decisión de negocio (Jean, 2026-12-21): hay servicios cuya duración y precio dependen del
-- cliente. Se guardan en 0 ("sin duración fija" / "precio a definir"), sin columnas nuevas ni
-- cambios de datos. Un turno con al menos un servicio sin duración fija no tiene fin
-- determinado: se guarda con end_time = start_time y no participa del control de solapamiento
-- (ni bloquea a otros ni es bloqueado).
--
-- Solo relaja restricciones: no puede fallar con datos existentes. Sin cambios en el schema
-- local (SCHEMA_VERSION sigue en 9) ni en el gate de sync_pull.
--
-- La regla de solapamiento vive en cuatro lugares que deben coincidir:
--   1. GiST appointments_no_overlapping_active_slots: un int4range vacío ('[)' con inicio = fin)
--      no se solapa con nada, así que no cambia.
--   2. assert_appointment_slot_available (usada por sync_apply_record y las RPC del trabajador).
--   3. validate_appointment_slot (RPC de consulta).
--   4. hasTimeOverlap / validateNoOverlap en packages/core/src/validators.ts.
-- Funciones recreadas con extract-and-inject desde la definición vigente (00027); conservan
-- sus grants.

ALTER TABLE public.services DROP CONSTRAINT services_duration_positive;
ALTER TABLE public.services
  ADD CONSTRAINT services_duration_nonnegative CHECK (duration_minutes >= 0);

ALTER TABLE public.services DROP CONSTRAINT services_price_positive;
ALTER TABLE public.services
  ADD CONSTRAINT services_price_nonnegative CHECK (default_price_amount >= 0);

-- Turno sin duración fija: fin igual al inicio.
ALTER TABLE public.appointments DROP CONSTRAINT appointments_time_order;
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_time_order CHECK (start_time <= end_time);

CREATE OR REPLACE FUNCTION public.assert_appointment_slot_available(p_business_id uuid, p_worker_id uuid, p_date text, p_start_time text, p_end_time text, p_status text, p_exclude_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF p_date IS NULL OR p_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION 'SYNC_INPUT: date must use YYYY-MM-DD' USING ERRCODE = '22023';
  END IF;

  IF p_start_time IS NULL OR p_start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_end_time IS NULL OR p_end_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_start_time > p_end_time THEN
    RAISE EXCEPTION 'SYNC_INPUT: appointment time range is invalid' USING ERRCODE = '22023';
  END IF;

  -- Turno sin duración fija (00033): no ocupa un rango, no compite por la agenda.
  IF p_start_time = p_end_time THEN
    RETURN;
  END IF;

  -- Estados que no ocupan slot (F6: Finalizado y Ausente liberan el horario).
  IF p_status IN ('cancelled', 'done', 'no_show') THEN
    RETURN;
  END IF;

  -- Turno sin trabajador: no compite por la agenda de ningún profesional.
  IF p_worker_id IS NULL THEN
    RETURN;
  END IF;

  PERFORM 1
  FROM public.appointments AS appointment
  WHERE appointment.business_id = p_business_id
    AND appointment.worker_id = p_worker_id
    AND appointment.date = p_date
    AND appointment.is_deleted = FALSE
    AND appointment.status NOT IN ('cancelled', 'done', 'no_show')
    AND (p_exclude_id IS NULL OR appointment.id <> p_exclude_id)
    -- Los turnos sin duración fija existentes tampoco bloquean (00033).
    AND appointment.start_time < appointment.end_time
    AND appointment.start_time < p_end_time
    AND appointment.end_time > p_start_time;

  IF FOUND THEN
    RAISE EXCEPTION 'SYNC_CONFLICT: appointment overlaps an active slot' USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_appointment_slot(p_worker_id uuid, p_date text, p_start_time text, p_end_time text, p_exclude_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, start_time text, end_time text, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_business_id UUID;
  v_role TEXT;
  v_current_worker_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'SYNC_UNAUTHORIZED: authentication is required' USING ERRCODE = '28000';
  END IF;

  IF p_date IS NULL OR p_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION 'SYNC_INPUT: date must use YYYY-MM-DD' USING ERRCODE = '22023';
  END IF;

  IF p_start_time IS NULL OR p_start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_end_time IS NULL OR p_end_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_start_time > p_end_time THEN
    RAISE EXCEPTION 'SYNC_INPUT: appointment time range is invalid' USING ERRCODE = '22023';
  END IF;

  SELECT profile.business_id, profile.role, profile.worker_id
  INTO v_business_id, v_role, v_current_worker_id
  FROM public.user_profiles AS profile
  WHERE profile.id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SYNC_UNAUTHORIZED: authenticated user has no profile' USING ERRCODE = '28000';
  END IF;

  IF v_role = 'worker' AND p_worker_id IS DISTINCT FROM v_current_worker_id THEN
    RAISE EXCEPTION 'SYNC_FORBIDDEN: workers can only inspect their own agenda' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.workers
    WHERE workers.id = p_worker_id
      AND workers.business_id = v_business_id
  ) THEN
    RAISE EXCEPTION 'SYNC_FORBIDDEN: worker is outside the authenticated business' USING ERRCODE = '42501';
  END IF;

  -- Turno sin duración fija (00033): no tiene conflictos.
  IF p_start_time = p_end_time THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT appointment.id, appointment.start_time, appointment.end_time, appointment.status
  FROM public.appointments AS appointment
  WHERE appointment.business_id = v_business_id
    AND appointment.worker_id = p_worker_id
    AND appointment.date = p_date
    AND appointment.is_deleted = FALSE
    AND appointment.status NOT IN ('cancelled', 'done', 'no_show')
    AND (p_exclude_id IS NULL OR appointment.id <> p_exclude_id)
    -- Los turnos sin duración fija existentes no son conflicto (00033).
    AND appointment.start_time < appointment.end_time
    AND appointment.start_time < p_end_time
    AND appointment.end_time > p_start_time
  ORDER BY appointment.start_time, appointment.end_time;
END;
$function$;

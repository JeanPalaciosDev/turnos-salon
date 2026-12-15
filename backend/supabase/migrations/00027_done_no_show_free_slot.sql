-- Migración 00027 — Finalizado y Ausente liberan el horario (F6)
--
-- Decisión de negocio (Jean, 2026-12-15): un turno Ausente o Finalizado deja libre su horario,
-- igual que uno Cancelado. Antes solo Cancelado lo liberaba: no se podía agendar a otro cliente
-- en el hueco de un ausente (reproducido en la Etapa 1: exclusion_violation).
--
-- La regla vive en cuatro lugares que deben coincidir:
--   1. Restricción GiST appointments_no_overlapping_active_slots (00004).
--   2. assert_appointment_slot_available (versión vigente de 00010), usada por sync_apply_record.
--   3. validate_appointment_slot (00006), RPC de consulta.
--   4. SLOT_FREEING_STATUSES / occupiesSlot en packages/core/src/validators.ts.
--
-- La restricción nueva es menos estricta que la anterior: no puede fallar con datos existentes.
-- Reabrir un turno (Ausente → Pendiente) que choca con otro sí falla, por la restricción o por
-- assert_appointment_slot_available; la app avisa antes cuando puede.
-- Funciones recreadas con extract-and-inject desde la definición vigente; conservan sus grants.

ALTER TABLE public.appointments DROP CONSTRAINT appointments_no_overlapping_active_slots;

ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_no_overlapping_active_slots
  EXCLUDE USING gist (
    worker_id WITH =,
    date WITH =,
    int4range(
      (split_part(start_time, ':', 1)::integer * 60) + split_part(start_time, ':', 2)::integer,
      (split_part(end_time, ':', 1)::integer * 60) + split_part(end_time, ':', 2)::integer,
      '[)'
    ) WITH &&
  )
  WHERE (is_deleted = FALSE AND status NOT IN ('cancelled', 'done', 'no_show'));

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
    OR p_start_time >= p_end_time THEN
    RAISE EXCEPTION 'SYNC_INPUT: appointment time range is invalid' USING ERRCODE = '22023';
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
    OR p_start_time >= p_end_time THEN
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

  RETURN QUERY
  SELECT appointment.id, appointment.start_time, appointment.end_time, appointment.status
  FROM public.appointments AS appointment
  WHERE appointment.business_id = v_business_id
    AND appointment.worker_id = p_worker_id
    AND appointment.date = p_date
    AND appointment.is_deleted = FALSE
    AND appointment.status NOT IN ('cancelled', 'done', 'no_show')
    AND (p_exclude_id IS NULL OR appointment.id <> p_exclude_id)
    AND appointment.start_time < p_end_time
    AND appointment.end_time > p_start_time
  ORDER BY appointment.start_time, appointment.end_time;
END;
$function$;

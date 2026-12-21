-- Migración 00034 — Se permiten turnos solapados del mismo trabajador
--
-- Decisión de negocio (Jean, 2026-12-21): en la práctica un trabajador atiende a varias
-- clientas a la vez intercalándolas (p. ej. mientras actúa un tinte). El control de
-- solapamiento impedía registrar ese comportamiento normal, así que se elimina por completo.
--
-- La regla vivía en cuatro lugares; esta migración quita los tres del servidor y el cliente
-- deja de validarlo en packages/core y en el repositorio de turnos:
--   1. GiST appointments_no_overlapping_active_slots → se borra.
--   2. assert_appointment_slot_available → solo valida formato y orden de fecha/hora.
--      Se conserva la firma: la llaman sync_apply_record y las RPC del trabajador (00029,
--      00030, 00032), que no cambian.
--   3. validate_appointment_slot → conserva los controles de autenticación y alcance, pero
--      nunca devuelve conflictos. Se mantiene por compatibilidad con la edge function
--      validate-slot y con clientes viejos.
--
-- Solo relaja restricciones: no toca datos ni el schema local (SCHEMA_VERSION sigue en 9).
-- Los teléfonos sin la OTA siguen validando el solapamiento en local hasta actualizarse, pero
-- el servidor ya no rechaza lo que sincronicen.

ALTER TABLE public.appointments DROP CONSTRAINT appointments_no_overlapping_active_slots;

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

  -- Sin control de solapamiento (00034): un trabajador puede atender turnos intercalados.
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

  -- Sin control de solapamiento (00034): nunca hay conflictos.
  RETURN;
END;
$function$;

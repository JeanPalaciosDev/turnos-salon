-- El trabajador cambia el estado de sus propios turnos desde la agenda. Es la única vía de
-- escritura del trabajador sobre appointments (sin UPDATE directo ni push genérico).
-- Estados permitidos: created, pending, in_progress, done, no_show. Cancelar sigue siendo
-- solo del dueño, y un turno cancelado no se puede reabrir desde aquí.

CREATE OR REPLACE FUNCTION public.set_own_appointment_status(
  p_appointment_id UUID,
  p_status TEXT
)
RETURNS public.appointments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
  updated_appointment public.appointments;
BEGIN
  IF auth.uid() IS NULL OR public.get_user_role() <> 'worker' THEN
    RAISE EXCEPTION 'Only workers can change the status of their own appointments';
  END IF;

  IF p_status NOT IN ('created', 'pending', 'in_progress', 'done', 'no_show') THEN
    RAISE EXCEPTION 'Status not allowed for workers';
  END IF;

  UPDATE public.appointments
  SET status = p_status
  WHERE id = p_appointment_id
    AND business_id = public.get_user_business_id()
    AND worker_id = public.get_user_worker_id()
    AND status <> 'cancelled'
    AND is_deleted = FALSE
  RETURNING * INTO updated_appointment;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment status cannot be changed';
  END IF;

  RETURN updated_appointment;
END;
$function$;

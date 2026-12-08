-- La RPC complete_own_appointment (00003) usaba los estados 'scheduled' → 'completed',
-- que ya no existen: el esquema usa 'created' → 'done'. Con eso el trabajador nunca
-- podía marcar un turno completado (el servidor respondía "Appointment cannot be completed").
-- Se reemplaza la función con los estados actuales. Sin cambios de permisos.

CREATE OR REPLACE FUNCTION public.complete_own_appointment(p_appointment_id UUID)
RETURNS public.appointments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  completed_appointment public.appointments;
BEGIN
  IF auth.uid() IS NULL OR public.get_user_role() <> 'worker' THEN
    RAISE EXCEPTION 'Only workers can complete their own appointments';
  END IF;

  UPDATE public.appointments
  SET status = 'done'
  WHERE id = p_appointment_id
    AND business_id = public.get_user_business_id()
    AND worker_id = public.get_user_worker_id()
    AND status = 'created'
    AND is_deleted = FALSE
  RETURNING * INTO completed_appointment;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment cannot be completed';
  END IF;

  RETURN completed_appointment;
END;
$$;


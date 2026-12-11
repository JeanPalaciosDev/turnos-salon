-- El trabajador solo podía completar turnos en estado 'created' (00021). Con los seis
-- estados del rediseño, el dueño puede mover un turno a 'pending' o 'in_progress' y
-- el trabajador dejaba de poder completarlo. Se permiten los tres estados abiertos,
-- los mismos que cuentan para el anti-solapamiento. Sin cambios de permisos.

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
    AND status IN ('created', 'pending', 'in_progress')
    AND is_deleted = FALSE
  RETURNING * INTO completed_appointment;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment cannot be completed';
  END IF;

  RETURN completed_appointment;
END;
$$;

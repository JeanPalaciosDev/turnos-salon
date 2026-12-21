import { useEffect } from 'react';

import { useFormSubmit } from '../lib/useFormSubmit';
import { useAppointmentDraft } from './appointmentDraft';

/**
 * Envío del formulario de turno (alta y edición). Como `useFormSubmit`, pero los errores se
 * limpian en cuanto cambia cualquier campo del borrador.
 */
export function useAppointmentForm(fallback: string) {
  const draft = useAppointmentDraft();
  const { busy, errors, setErrors, submit } = useFormSubmit(fallback);

  useEffect(() => {
    setErrors([]);
  }, [draft, setErrors]);

  return { draft, busy, errors, setErrors, submit };
}

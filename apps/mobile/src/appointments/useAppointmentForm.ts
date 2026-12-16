import { useEffect, useState } from 'react';

import { useFormSubmit } from '../lib/useFormSubmit';
import { useAppointmentDraft } from './appointmentDraft';
import { AppointmentOverlapError } from './appointmentRepository';

/**
 * Envío del formulario de turno (alta y edición). Como `useFormSubmit`, pero el solapamiento
 * no va al pie: queda en `overlap` para mostrarlo junto al campo Hora con su alternativa. Los
 * errores se limpian en cuanto cambia cualquier campo del borrador.
 */
export function useAppointmentForm(fallback: string) {
  const draft = useAppointmentDraft();
  const { busy, errors, setErrors, submit: submitForm } = useFormSubmit(fallback);
  const [overlap, setOverlap] = useState<AppointmentOverlapError | null>(null);

  useEffect(() => {
    setErrors([]);
    setOverlap(null);
  }, [draft, setErrors]);

  const submit = (action: () => Promise<void>) =>
    submitForm(async () => {
      setOverlap(null);
      try {
        await action();
      } catch (e) {
        if (e instanceof AppointmentOverlapError) {
          setOverlap(e);
          return;
        }
        throw e;
      }
    });

  return { draft, busy, errors, setErrors, overlap, submit };
}

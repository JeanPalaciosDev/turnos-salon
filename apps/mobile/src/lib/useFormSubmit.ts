import { useState } from 'react';

import { errorMessages } from './errors';

/**
 * Estado de envío de un formulario: marca `busy`, limpia los errores, corre la acción y convierte
 * lo que falle en mensajes (los de validación, uno por línea; si no, `fallback`).
 */
export function useFormSubmit(fallback: string) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const submit = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setErrors([]);
    try {
      await action();
    } catch (e) {
      setErrors(errorMessages(e, fallback));
    } finally {
      setBusy(false);
    }
  };

  return { busy, errors, setErrors, submit };
}

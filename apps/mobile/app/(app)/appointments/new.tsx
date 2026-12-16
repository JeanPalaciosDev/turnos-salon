import { useEffect, useState } from 'react';

import { useAuth } from '../../../src/auth/AuthProvider';
import { createAppointmentWithServices } from '../../../src/appointments/appointmentRepository';
import {
  draftToAppointment,
  getAppointmentDraft,
  resetAppointmentDraft,
  useAppointmentDraft,
} from '../../../src/appointments/appointmentDraft';
import { AppointmentDraftFields } from '../../../src/appointments/AppointmentDraftFields';
import { returnTo } from '../../../src/navigation/navigate';
import { FormHint, FormScreen } from '../../../src/components/forms';
import { useFormSubmit } from '../../../src/lib/useFormSubmit';

/** Pantalla 13 — Turno, Nuevo (§8.7). Los campos abren modales que llenan el borrador. */
export default function AppointmentNewScreen() {
  const { profile, syncNow } = useAuth();
  const draft = useAppointmentDraft();
  const [initialized, setInitialized] = useState(false);
  const { busy, errors, submit } = useFormSubmit('No se pudo guardar el turno.');

  // Al abrir un turno nuevo, empezar con el borrador limpio (una sola vez).
  useEffect(() => {
    if (!initialized) {
      // Conserva la fecha que llegó desde la agenda; limpia el resto.
      const { date } = getAppointmentDraft();
      resetAppointmentDraft(date ? { date } : undefined);
      setInitialized(true);
    }
  }, [initialized]);

  const onSave = () =>
    submit(async () => {
      if (!profile) return;
      await createAppointmentWithServices(profile, draftToAppointment(draft));
      const createdDate = draft.date ?? '';
      void syncNow();
      resetAppointmentDraft();
      returnTo('/(app)/agenda', { date: createdDate });
    });

  return (
    <FormScreen
      title="Nuevo turno"
      errors={errors}
      submitLabel="Guardar turno"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!profile}
    >
      <AppointmentDraftFields />
      <FormHint text="El turno se crea con estado Creado." />
    </FormScreen>
  );
}

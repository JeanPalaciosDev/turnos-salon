import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { updateAppointmentWithServices } from '../../../../src/appointments/appointmentRepository';
import { loadAppointmentDetail } from '../../../../src/appointments/appointmentDetail';
import {
  draftToAppointment,
  resetAppointmentDraft,
} from '../../../../src/appointments/appointmentDraft';
import { AppointmentDraftFields } from '../../../../src/appointments/AppointmentDraftFields';
import { Button } from '../../../../src/components/atoms';
import { FormScreen } from '../../../../src/components/forms';
import { useAppointmentForm } from '../../../../src/appointments/useAppointmentForm';

/** Pantalla 14 — Turno, Editar (§8.8). El estado se cambia desde la agenda. */
export default function AppointmentEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const { draft, busy, errors, setErrors, overlap, submit } = useAppointmentForm(
    'No se pudo guardar el turno.'
  );

  // Precargar el borrador con el turno actual (una sola vez).
  useEffect(() => {
    if (!profile || !id || loaded) return;
    let alive = true;
    void (async () => {
      try {
        const { appointment: appt, serviceIds, serviceNames, clientName, workerName } =
          await loadAppointmentDetail(profile, id);
        if (!alive) return;
        resetAppointmentDraft({
          clientId: appt.clientId,
          clientName,
          workerId: appt.workerId,
          workerName,
          serviceIds,
          serviceNames,
          date: appt.date,
          time: appt.startTime,
        });
        setLoaded(true);
      } catch (e) {
        if (alive) setErrors([e instanceof Error ? e.message : 'No se pudo cargar el turno.']);
      }
    })();
    return () => {
      alive = false;
    };
  }, [profile, id, loaded, setErrors]);

  const onSave = () =>
    submit(async () => {
      if (!profile || !id) return;
      await updateAppointmentWithServices(profile, id, draftToAppointment(draft));
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Editar turno"
      errors={errors}
      submitLabel="Guardar cambios"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!loaded}
      secondaryActions={
        <Button
          variant="danger-ghost"
          label="Eliminar turno"
          onPress={() => router.push(`/(app)/appointments/${id}/delete`)}
        />
      }
    >
      <AppointmentDraftFields overlap={overlap} />
    </FormScreen>
  );
}

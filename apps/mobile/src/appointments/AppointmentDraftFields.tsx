import { router } from 'expo-router';

import { FormGroup, FormLabel, FormSelect } from '../components/forms';
import { formatIsoDateLong } from '../lib/clock';
import { useFormatTime } from '../lib/hourFormat';
import { useAppointmentDraft } from './appointmentDraft';

/**
 * Cliente, trabajador, servicios, fecha y hora de un turno (alta y edición). Cada campo abre su
 * selector, que escribe en el borrador compartido (appointmentDraft).
 */
export function AppointmentDraftFields() {
  const draft = useAppointmentDraft();
  const formatTime = useFormatTime();

  return (
    <>
      <FormGroup>
        <FormLabel label="Cliente" required />
        <FormSelect
          value={draft.clientName ?? ''}
          placeholder="Elegir cliente"
          onPress={() => router.push('/(app)/appointments/pick-client')}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Trabajador" required />
        <FormSelect
          value={draft.workerName ?? ''}
          placeholder="Elegir trabajador"
          onPress={() => router.push('/(app)/appointments/pick-worker')}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Servicios" required />
        <FormSelect
          value={draft.serviceNames.join(', ')}
          placeholder="Elegir servicios"
          onPress={() => router.push('/(app)/appointments/pick-services')}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Fecha" required />
        <FormSelect
          value={draft.date ? formatIsoDateLong(draft.date) : ''}
          placeholder="Elegir fecha"
          onPress={() => router.push('/(app)/appointments/pick-date')}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Hora" required />
        <FormSelect
          value={draft.time ? formatTime(draft.time) : ''}
          placeholder="Elegir hora"
          onPress={() => router.push('/(app)/appointments/pick-time')}
        />
      </FormGroup>
    </>
  );
}

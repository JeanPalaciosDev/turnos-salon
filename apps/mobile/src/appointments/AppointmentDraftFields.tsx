import { router } from 'expo-router';

import { Button } from '../components/atoms';
import { FormGroup, FormHint, FormLabel, FormSelect } from '../components/forms';
import { formatIsoDateLong } from '../lib/clock';
import { patchAppointmentDraft, useAppointmentDraft } from './appointmentDraft';
import type { AppointmentOverlapError } from './appointmentRepository';

/** "18:00:00" o "18:00" → "18:00". */
const hhmm = (time: string) => time.slice(0, 5);

/** Qué pasó y qué hacer (design.md §8): con quién choca y cómo resolverlo. */
function overlapMessage(overlap: AppointmentOverlapError, workerName?: string): string {
  const who = workerName ? `de ${workerName}` : 'del mismo trabajador';
  const first = overlap.conflicts[0];
  const when = first ? ` (${hhmm(first.start_time)}–${hhmm(first.end_time)})` : '';
  const next = overlap.suggestedStart
    ? `El primer horario libre es a las ${overlap.suggestedStart}.`
    : 'Ese día ya no queda un hueco con esta duración.';
  return `Este horario se superpone con otro turno ${who}${when}. ${next} También puedes reasignar el turno a otro trabajador.`;
}

interface AppointmentDraftFieldsProps {
  /** Solapamiento del último intento de guardar: se muestra bajo el campo Hora. */
  overlap?: AppointmentOverlapError | null;
}

/**
 * Cliente, trabajador, servicios, fecha y hora de un turno (alta y edición). Cada campo abre su
 * selector, que escribe en el borrador compartido (appointmentDraft).
 */
export function AppointmentDraftFields({ overlap }: AppointmentDraftFieldsProps) {
  const draft = useAppointmentDraft();
  const suggested = overlap?.suggestedStart;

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
        <FormLabel label="Trabajador" />
        <FormSelect
          value={draft.workerName ?? ''}
          placeholder="Sin asignar"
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
          value={draft.time ?? ''}
          placeholder="Elegir hora"
          onPress={() => router.push('/(app)/appointments/pick-time')}
        />
        {overlap ? <FormHint text={overlapMessage(overlap, draft.workerName)} variant="error" /> : null}
        {suggested ? (
          <Button
            variant="secondary"
            label={`Usar las ${suggested}`}
            onPress={() => patchAppointmentDraft({ time: suggested })}
          />
        ) : null}
      </FormGroup>
    </>
  );
}

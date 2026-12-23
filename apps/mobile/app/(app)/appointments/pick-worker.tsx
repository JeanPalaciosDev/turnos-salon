import { useState } from 'react';
import { Keyboard } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeWorkers } from '../../../src/workers/workerRepository';
import type { WorkerModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { matchesNameOrPhone } from '../../../src/lib/search';
import {
  draftLinePartners,
  getAppointmentDraft,
  setDraftLineWorker,
} from '../../../src/appointments/appointmentDraft';
import { createdFirst, useCreatedInPicker } from '../../../src/appointments/pickerCreation';
import { PickerOptionRow, PickerScreen } from '../../../src/components/modals';

function pickerSubtitle(serviceName: string, partners: { name: string }[]): string {
  const together = partners.map((p) => p.name).join(' y ');
  return together ? `Quién hace ${serviceName} junto con ${together}` : `Quién hace ${serviceName}`;
}

/**
 * Pantalla 19 — Buscador de trabajadores (§8.7). Elige quién hace un servicio del turno (`line`).
 * Primero van los que suelen hacerlo; cualquiera se puede elegir, salvo quien ya hace otra parte del
 * mismo servicio.
 */
export default function PickWorkerModal() {
  const { profile } = useAuth();
  const { line: lineKey } = useLocalSearchParams<{ line: string }>();
  const [line] = useState(() => getAppointmentDraft().lines.find((l) => l.key === lineKey));
  // Quienes ya hacen otra parte de este servicio (repartido): no se pueden repetir.
  const [partners] = useState(() => (line ? draftLinePartners(line) : []));
  const [selected, setSelected] = useState(line?.workerId);
  const [query, setQuery] = useState('');

  // Lo recién creado vuelve elegido, y sin una búsqueda que pueda ocultarlo.
  const createdIds = useCreatedInPicker('worker', (id) => {
    setSelected(id);
    setQuery('');
  });

  const allWorkers = useObservable(
    () => (profile ? observeWorkers(profile) : undefined),
    [profile?.id],
    [] as WorkerModel[],
  );
  const workers = allWorkers.filter((w) => !partners.some((p) => p.id === w.id));
  // Por nombre o por teléfono. El filtro solo oculta filas: confirmar busca en la lista completa.
  const matching = workers.filter((w) => matchesNameOrPhone(w.name, w.phone, query));
  const doesIt = (w: WorkerModel) =>
    !line || w.serviceIds.length === 0 || w.serviceIds.includes(line.serviceId);
  const shown = createdFirst(
    [...matching.filter(doesIt), ...matching.filter((w) => !doesIt(w))],
    createdIds,
  );
  const chosen = workers.find((w) => w.id === selected);

  const confirm = () => {
    if (chosen && line) setDraftLineWorker(line.key, { id: chosen.id, name: chosen.name });
  };

  return (
    <PickerScreen
      title="Trabajadores"
      subtitle={line ? pickerSubtitle(line.serviceName, partners) : undefined}
      createLabel="Crear nuevo trabajador"
      createHref="/(app)/workers/new"
      canConfirm={chosen !== undefined}
      emptyLabel="Elige un trabajador"
      onConfirm={confirm}
      search={{
        query,
        onQueryChange: setQuery,
        placeholder: 'Buscar por nombre o teléfono...',
        noResults: workers.length > 0 && shown.length === 0,
      }}
    >
      {shown.map((w) => (
        <PickerOptionRow
          key={w.id}
          label={w.name}
          subtitle={
            doesIt(w) ? w.phone : [w.phone, 'No suele hacer este servicio'].filter(Boolean).join(' · ')
          }
          avatar={{ name: w.name }}
          selected={selected === w.id}
          isNew={createdIds.includes(w.id)}
          onPress={() => {
            // Al elegir se cierra el teclado para que quede a la vista el botón de confirmar.
            Keyboard.dismiss();
            setSelected(w.id);
          }}
        />
      ))}
    </PickerScreen>
  );
}

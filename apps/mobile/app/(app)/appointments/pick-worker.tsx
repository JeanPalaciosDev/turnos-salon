import { useState } from 'react';
import { Keyboard } from 'react-native';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeWorkers } from '../../../src/workers/workerRepository';
import type { WorkerModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { matchesNameOrPhone } from '../../../src/lib/search';
import {
  getAppointmentDraft,
  patchAppointmentDraft,
} from '../../../src/appointments/appointmentDraft';
import { createdFirst, useCreatedInPicker } from '../../../src/appointments/pickerCreation';
import { PickerOptionRow, PickerScreen } from '../../../src/components/modals';

/** Pantalla 19 — Buscador de trabajadores (§8.7). Selección única, datos reales. */
export default function PickWorkerModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState(() => getAppointmentDraft().workerId);
  const [query, setQuery] = useState('');

  // Lo recién creado vuelve elegido, y sin una búsqueda que pueda ocultarlo.
  const createdIds = useCreatedInPicker('worker', (id) => {
    setSelected(id);
    setQuery('');
  });

  const workers = useObservable(
    () => (profile ? observeWorkers(profile) : undefined),
    [profile?.id],
    [] as WorkerModel[],
  );
  // Por nombre o por teléfono. El filtro solo oculta filas: confirmar busca en la lista completa.
  const matching = workers.filter((w) => matchesNameOrPhone(w.name, w.phone, query));
  const shown = createdFirst(matching, createdIds);
  const chosen = workers.find((w) => w.id === selected);

  const confirm = () => {
    if (chosen) patchAppointmentDraft({ workerId: chosen.id, workerName: chosen.name });
  };

  return (
    <PickerScreen
      title="Trabajadores"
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
          subtitle={w.phone}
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

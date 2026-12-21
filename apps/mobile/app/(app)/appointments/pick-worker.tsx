import { useState } from 'react';
import { Keyboard } from 'react-native';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeWorkers } from '../../../src/workers/workerRepository';
import type { WorkerModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { matchesNameOrPhone, matchesSearch } from '../../../src/lib/search';
import { patchAppointmentDraft } from '../../../src/appointments/appointmentDraft';
import { PickerOptionRow, PickerScreen } from '../../../src/components/modals';

const UNASSIGNED = 'none';
const UNASSIGNED_LABEL = 'Sin asignar';

/** Pantalla 19 — Buscador de trabajadores (§8.7). Con "Sin asignar", datos reales. */
export default function PickWorkerModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState<string>(UNASSIGNED);
  const [query, setQuery] = useState('');

  const workers = useObservable(
    () => (profile ? observeWorkers(profile) : undefined),
    [profile?.id],
    [] as WorkerModel[],
  );
  // Por nombre o por teléfono. El filtro solo oculta filas: confirmar busca en la lista completa.
  const shown = workers.filter((w) => matchesNameOrPhone(w.name, w.phone, query));
  const showUnassigned = matchesSearch(UNASSIGNED_LABEL, query);

  const choose = (id: string) => {
    // Al elegir se cierra el teclado para que quede a la vista el botón de confirmar.
    Keyboard.dismiss();
    setSelected(id);
  };

  const confirm = () => {
    if (selected === UNASSIGNED) {
      patchAppointmentDraft({ workerId: undefined, workerName: UNASSIGNED_LABEL });
      return;
    }
    const chosen = workers.find((w) => w.id === selected);
    if (chosen) patchAppointmentDraft({ workerId: chosen.id, workerName: chosen.name });
  };

  return (
    <PickerScreen
      title="Trabajadores"
      createLabel="Crear nuevo trabajador"
      createHref="/(app)/workers/new"
      onConfirm={confirm}
      search={{
        query,
        onQueryChange: setQuery,
        placeholder: 'Buscar por nombre o teléfono...',
        noResults: !showUnassigned && shown.length === 0,
      }}
    >
      {showUnassigned ? (
        <PickerOptionRow
          label={UNASSIGNED_LABEL}
          selected={selected === UNASSIGNED}
          onPress={() => choose(UNASSIGNED)}
        />
      ) : null}
      {shown.map((w) => (
        <PickerOptionRow
          key={w.id}
          label={w.name}
          subtitle={w.phone}
          avatar={{ name: w.name }}
          selected={selected === w.id}
          onPress={() => choose(w.id)}
        />
      ))}
    </PickerScreen>
  );
}

import { useState } from 'react';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeWorkers } from '../../../src/workers/workerRepository';
import type { WorkerModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { patchAppointmentDraft } from '../../../src/appointments/appointmentDraft';
import { PickerOptionRow, PickerScreen } from '../../../src/components/modals';

const UNASSIGNED = 'none';

/** Pantalla 19 — Buscador de trabajadores (§8.7). Con "Sin asignar", datos reales. */
export default function PickWorkerModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState<string>(UNASSIGNED);

  const workers = useObservable(
    () => (profile ? observeWorkers(profile) : undefined),
    [profile?.id],
    [] as WorkerModel[],
  );

  const confirm = () => {
    if (selected === UNASSIGNED) {
      patchAppointmentDraft({ workerId: undefined, workerName: 'Sin asignar' });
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
    >
      <PickerOptionRow
        label="Sin asignar"
        selected={selected === UNASSIGNED}
        onPress={() => setSelected(UNASSIGNED)}
      />
      {workers.map((w) => (
        <PickerOptionRow
          key={w.id}
          label={w.name}
          avatar={{ name: w.name }}
          selected={selected === w.id}
          onPress={() => setSelected(w.id)}
        />
      ))}
    </PickerScreen>
  );
}

import { useState } from 'react';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeClients } from '../../../src/clients/clientRepository';
import type { ClientModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { patchAppointmentDraft } from '../../../src/appointments/appointmentDraft';
import { PickerOptionRow, PickerScreen } from '../../../src/components/modals';

/** Pantalla 18 — Buscador de clientes (§8.7). Selección única, datos reales. */
export default function PickClientModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);

  const clients = useObservable(
    () => (profile ? observeClients(profile) : undefined),
    [profile?.id],
    [] as ClientModel[],
  );

  const confirm = () => {
    const chosen = clients.find((c) => c.id === selected);
    if (chosen) patchAppointmentDraft({ clientId: chosen.id, clientName: chosen.name });
  };

  return (
    <PickerScreen
      title="Clientes"
      createLabel="Crear nuevo cliente"
      createHref="/(app)/clients/new"
      onConfirm={confirm}
    >
      {clients.map((c) => (
        <PickerOptionRow
          key={c.id}
          label={c.name}
          avatar={{ name: c.name }}
          selected={selected === c.id}
          onPress={() => setSelected(c.id)}
        />
      ))}
    </PickerScreen>
  );
}

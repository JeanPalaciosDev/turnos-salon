import { useState } from 'react';
import { Keyboard } from 'react-native';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeClients } from '../../../src/clients/clientRepository';
import type { ClientModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { matchesNameOrPhone } from '../../../src/lib/search';
import { patchAppointmentDraft } from '../../../src/appointments/appointmentDraft';
import { PickerOptionRow, PickerScreen } from '../../../src/components/modals';

/** Pantalla 18 — Buscador de clientes (§8.7). Selección única, datos reales. */
export default function PickClientModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const clients = useObservable(
    () => (profile ? observeClients(profile) : undefined),
    [profile?.id],
    [] as ClientModel[],
  );
  // Por nombre o por teléfono. El filtro solo oculta filas: confirmar busca en la lista completa.
  const shown = clients.filter((c) => matchesNameOrPhone(c.name, c.phone, query));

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
      search={{
        query,
        onQueryChange: setQuery,
        placeholder: 'Buscar por nombre o teléfono...',
        noResults: clients.length > 0 && shown.length === 0,
      }}
    >
      {shown.map((c) => (
        <PickerOptionRow
          key={c.id}
          label={c.name}
          subtitle={c.phone}
          avatar={{ name: c.name }}
          selected={selected === c.id}
          onPress={() => {
            // Al elegir se cierra el teclado para que quede a la vista el botón de confirmar.
            Keyboard.dismiss();
            setSelected(c.id);
          }}
        />
      ))}
    </PickerScreen>
  );
}

import { useState } from 'react';
import { Keyboard } from 'react-native';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeClients } from '../../../src/clients/clientRepository';
import type { ClientModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { matchesNameOrPhone } from '../../../src/lib/search';
import {
  getAppointmentDraft,
  patchAppointmentDraft,
} from '../../../src/appointments/appointmentDraft';
import { createdFirst, useCreatedInPicker } from '../../../src/appointments/pickerCreation';
import { PickerOptionRow, PickerScreen } from '../../../src/components/modals';

/** Pantalla 18 — Buscador de clientes (§8.7). Selección única, datos reales. */
export default function PickClientModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState(() => getAppointmentDraft().clientId);
  const [query, setQuery] = useState('');

  // Lo recién creado vuelve elegido, y sin una búsqueda que pueda ocultarlo.
  const createdIds = useCreatedInPicker('client', (id) => {
    setSelected(id);
    setQuery('');
  });

  const clients = useObservable(
    () => (profile ? observeClients(profile) : undefined),
    [profile?.id],
    [] as ClientModel[],
  );
  // Por nombre o por teléfono. El filtro solo oculta filas: confirmar busca en la lista completa.
  const shown = createdFirst(clients, createdIds).filter((c) =>
    matchesNameOrPhone(c.name, c.phone, query),
  );
  const chosen = clients.find((c) => c.id === selected);

  const confirm = () => {
    if (chosen) patchAppointmentDraft({ clientId: chosen.id, clientName: chosen.name });
  };

  return (
    <PickerScreen
      title="Clientes"
      createLabel="Crear nuevo cliente"
      createHref="/(app)/clients/new"
      canConfirm={chosen !== undefined}
      emptyLabel="Elige un cliente"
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
          isNew={createdIds.includes(c.id)}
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

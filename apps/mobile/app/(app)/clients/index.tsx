import { useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeClients } from '../../../src/clients/clientRepository';
import type { ClientModel } from '../../../src/database';
import { useObservableLoaded } from '../../../src/lib/useObservable';
import {
  ListEmptyState,
  ListItem,
  ListScreenHeader,
  RowActionMenu,
  type RowAnchor,
} from '../../../src/components/lists';
import { matchesNameOrPhone } from '../../../src/lib/search';
import { AppScreen } from '../../../src/components';
import { FabButton } from '../../../src/components/atoms';
import { SearchInputBar } from '../../../src/components/forms';
import { openCall, openSms, openWhatsApp } from '../../../src/lib/contactLinks';

/** Pantalla 10 — Clientes, Lista (§8.5). Conectada a datos reales. */
export default function ClientsListScreen() {
  const { profile } = useAuth();
  const [menu, setMenu] = useState<{ client: ClientModel; anchor: RowAnchor } | null>(null);
  const [query, setQuery] = useState('');

  const { value: clients, loaded: clientsLoaded } = useObservableLoaded(
    () => (profile ? observeClients(profile) : undefined),
    [profile?.id],
    [] as ClientModel[],
  );
  // Por nombre (sin tildes ni mayúsculas) o por teléfono.
  const shown = clients.filter((c) => matchesNameOrPhone(c.name, c.phone, query));

  return (
    <AppScreen fab={<FabButton onPress={() => router.push('/(app)/clients/new')} />}>
      <ScrollView>
        <ListScreenHeader
          title="Clientes"
          count={clients.length}
          countLabel={clients.length === 1 ? 'cliente' : 'clientes'}
        />
        <SearchInputBar placeholder="Buscar por nombre o teléfono..." value={query} onChangeText={setQuery} />
        {!clientsLoaded ? null : clients.length === 0 ? (
          <ListEmptyState text="Aún no tienes clientes. Crea el primero con +." />
        ) : shown.length === 0 ? (
          <ListEmptyState text="Ningún cliente coincide con la búsqueda." />
        ) : (
          shown.map((c) => (
            <ListItem
              key={c.id}
              avatar={{ name: c.name }}
              title={c.name}
              subtitle={`${c.phone ?? 'Sin teléfono'} · ${c.lastVisit ? `Última visita: ${c.lastVisit}` : 'Sin visitas'}`}
              onMenu={(anchor) => setMenu({ client: c, anchor })}
            />
          ))
        )}
      </ScrollView>
      <RowActionMenu
        anchor={menu?.anchor ?? null}
        onClose={() => setMenu(null)}
        actions={
          menu
            ? [
                ...(menu.client.phone
                  ? [
                      { label: 'Llamar', onPress: () => openCall(menu.client.phone as string) },
                      { label: 'Mensaje', onPress: () => openSms(menu.client.phone as string) },
                      { label: 'WhatsApp', onPress: () => openWhatsApp(menu.client.phone as string) },
                    ]
                  : []),
                { label: 'Editar', onPress: () => router.push(`/(app)/clients/${menu.client.id}/edit`) },
                {
                  label: 'Eliminar',
                  destructive: true,
                  onPress: () => router.push(`/(app)/clients/${menu.client.id}/delete`),
                },
              ]
            : []
        }
      />
    </AppScreen>
  );
}

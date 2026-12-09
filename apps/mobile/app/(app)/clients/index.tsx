import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeClients } from '../../../src/clients/clientRepository';
import type { ClientModel } from '../../../src/database/models';
import { useObservableLoaded } from '../../../src/lib/useObservable';
import { SyncNotice } from '../../../src/components/lists';
import { AppScreen } from '../../../src/components/AppScreen';
import { FabButton } from '../../../src/components/atoms';
import { SearchInputBar } from '../../../src/components/forms';
import {
  ListItem,
  ListScreenHeader,
  RowActionMenu,
  type RowAnchor,
} from '../../../src/components/lists';
import { openCall, openSms, openWhatsApp } from '../../../src/lib/contactLinks';
import { createStyles } from '../../../src/theme';

/** Pantalla 10 — Clientes, Lista (§8.5). Conectada a datos reales. */
export default function ClientsListScreen() {
  const { profile, requestSync } = useAuth();
  const styles = useStyles();
  const [menu, setMenu] = useState<{ client: ClientModel; anchor: RowAnchor } | null>(null);
  const [query, setQuery] = useState('');

  // Al abrir el listado se pide un pull; la lista se actualiza sola al llegar los datos.
  useFocusEffect(
    useCallback(() => {
      requestSync();
    }, [requestSync])
  );

  const { value: clients, loaded: clientsLoaded } = useObservableLoaded(
    () => (profile ? observeClients(profile) : undefined),
    [profile?.id],
    [] as ClientModel[],
  );
  // Búsqueda sin tildes ni mayúsculas.
  const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const shown = clients.filter((c) => normalize(c.name).includes(normalize(query.trim())));

  return (
    <AppScreen fab={<FabButton onPress={() => router.push('/(app)/clients/new')} />}>
      <ScrollView>
        <SyncNotice />
        <ListScreenHeader
          title="Clientes"
          count={clients.length}
          countLabel={clients.length === 1 ? 'cliente' : 'clientes'}
        />
        <SearchInputBar placeholder="Buscar clientes..." value={query} onChangeText={setQuery} />
        {!clientsLoaded ? null : clients.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Aún no tienes clientes. Crea el primero con +.</Text>
          </View>
        ) : shown.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Ningún cliente coincide con la búsqueda.</Text>
          </View>
        ) : (
          shown.map((c) => (
            <ListItem
              key={c.id}
              avatar={{ name: c.name }}
              title={c.name}
              subtitle={c.lastVisit ? `Última visita: ${c.lastVisit}` : 'Sin visitas'}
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

const useStyles = createStyles((t) => ({
  empty: { padding: t.spacing.xxl, alignItems: 'center' },
  emptyText: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
    textAlign: 'center',
  },
}));

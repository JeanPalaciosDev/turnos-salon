import { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeServices, setServiceActive } from '../../../src/services/serviceRepository';
import type { ServiceModel } from '../../../src/database';
import { useObservableLoaded } from '../../../src/lib/useObservable';
import {
  FilterBar,
  ListEmptyState,
  ListItem,
  ListScreenHeader,
  RowActionMenu,
  SyncNotice,
  type RowAnchor,
} from '../../../src/components/lists';
import { matchesSearch } from '../../../src/lib/search';
import { AppScreen } from '../../../src/components';
import { FabButton } from '../../../src/components/atoms';
import { SearchInputBar } from '../../../src/components/forms';
import { formatMoney } from '../../../src/lib/money';

const formatPrice = formatMoney;

/** Pantalla 6 — Servicios, Lista (§8.5). Conectada a datos reales. */
export default function ServicesListScreen() {
  const { profile, syncNow, requestSync } = useAuth();
  const [filter, setFilter] = useState('Todos');
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<{ service: ServiceModel; anchor: RowAnchor } | null>(null);

  // Al abrir el listado se pide un pull; la lista se actualiza sola al llegar los datos.
  useFocusEffect(
    useCallback(() => {
      requestSync();
    }, [requestSync])
  );

  const { value: services, loaded: servicesLoaded } = useObservableLoaded(
    () => (profile ? observeServices(profile) : undefined),
    [profile?.id],
    [] as ServiceModel[],
  );

  const visible = useMemo(() => {
    const byStatus =
      filter === 'Activos'
        ? services.filter((s) => s.isActive)
        : filter === 'Inactivos'
          ? services.filter((s) => !s.isActive)
          : services;
    return byStatus.filter((s) => matchesSearch(s.name, query));
  }, [services, filter, query]);

  return (
    <AppScreen fab={<FabButton onPress={() => router.push('/(app)/services/new')} />}>
      <ScrollView>
        <SyncNotice />
        <ListScreenHeader
          title="Servicios"
          count={services.length}
          countLabel={services.length === 1 ? 'servicio' : 'servicios'}
        />
        <SearchInputBar placeholder="Buscar servicios..." value={query} onChangeText={setQuery} />
        <FilterBar
          filters={['Todos', 'Activos', 'Inactivos']}
          selected={filter}
          onSelect={setFilter}
        />
        {!servicesLoaded ? null : services.length === 0 ? (
          <ListEmptyState text="Aún no tienes servicios. Crea el primero con +." />
        ) : visible.length === 0 ? (
          <ListEmptyState
            text={
              query.trim()
                ? 'Ningún servicio coincide con la búsqueda.'
                : filter === 'Activos'
                  ? 'No hay servicios activos.'
                  : 'No hay servicios inactivos.'
            }
          />
        ) : (
          visible.map((s) => (
            <ListItem
              key={s.id}
              avatar={{ name: s.name }}
              title={s.name}
              subtitle={`${s.durationMinutes} min · ${formatPrice(s.defaultPriceAmount, s.defaultPriceCurrency)}`}
              inactive={!s.isActive}
              onMenu={(anchor) => setMenu({ service: s, anchor })}
            />
          ))
        )}
      </ScrollView>
      <RowActionMenu
        anchor={menu?.anchor ?? null}
        onClose={() => setMenu(null)}
        actions={
          menu && profile
            ? [
                { label: 'Editar', onPress: () => router.push(`/(app)/services/${menu.service.id}/edit`) },
                {
                  label: menu.service.isActive ? 'Desactivar' : 'Activar',
                  onPress: () =>
                    void setServiceActive(profile, menu.service.id, !menu.service.isActive)
                      .then(() => syncNow())
                      .catch(() => Alert.alert('No se pudo cambiar el estado', 'Intenta de nuevo.')),
                },
                {
                  label: 'Eliminar',
                  destructive: true,
                  onPress: () => router.push(`/(app)/services/${menu.service.id}/delete`),
                },
              ]
            : []
        }
      />
    </AppScreen>
  );
}

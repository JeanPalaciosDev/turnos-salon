import { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeServices, setServiceActive } from '../../../src/services/serviceRepository';
import type { ServiceModel } from '../../../src/database/models';
import { useObservableLoaded } from '../../../src/lib/useObservable';
import { SyncNotice } from '../../../src/components/lists';
import { AppScreen } from '../../../src/components/AppScreen';
import { FabButton } from '../../../src/components/atoms';
import { SearchInputBar } from '../../../src/components/forms';
import {
  FilterBar,
  ListItem,
  ListScreenHeader,
  RowActionMenu,
  type RowAnchor,
} from '../../../src/components/lists';
import { createStyles } from '../../../src/theme';
import { formatMoney } from '../../../src/lib/money';

const formatPrice = formatMoney;

/** Pantalla 6 — Servicios, Lista (§8.5). Conectada a datos reales. */
export default function ServicesListScreen() {
  const { profile, syncNow, requestSync } = useAuth();
  const [filter, setFilter] = useState('Todos');
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<{ service: ServiceModel; anchor: RowAnchor } | null>(null);
  const styles = useStyles();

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
    const term = normalizeText(query.trim());
    return term ? byStatus.filter((s) => normalizeText(s.name).includes(term)) : byStatus;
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
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Aún no tienes servicios. Crea el primero con +.</Text>
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {query.trim()
                ? 'Ningún servicio coincide con la búsqueda.'
                : filter === 'Activos'
                  ? 'No hay servicios activos.'
                  : 'No hay servicios inactivos.'}
            </Text>
          </View>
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

// Búsqueda sin tildes ni mayúsculas.
const normalizeText = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

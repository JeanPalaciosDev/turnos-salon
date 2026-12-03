import { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeServices, setServiceActive } from '../../../src/services/serviceRepository';
import type { ServiceModel } from '../../../src/database/models';
import { useObservable } from '../../../src/lib/useObservable';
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

function formatPrice(amount: number, currency: string): string {
  const value = (amount / 100).toLocaleString('es', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `$${value} ${currency}`;
}

/** Pantalla 6 — Servicios, Lista (§8.5). Conectada a datos reales. */
export default function ServicesListScreen() {
  const { profile, syncNow } = useAuth();
  const [filter, setFilter] = useState('Todos');
  const [menu, setMenu] = useState<{ service: ServiceModel; anchor: RowAnchor } | null>(null);
  const styles = useStyles();

  const services = useObservable(
    () => (profile ? observeServices(profile) : undefined),
    [profile?.id],
    [] as ServiceModel[],
  );

  const visible = useMemo(() => {
    if (filter === 'Activos') return services.filter((s) => s.isActive);
    if (filter === 'Inactivos') return services.filter((s) => !s.isActive);
    return services;
  }, [services, filter]);

  return (
    <AppScreen fab={<FabButton onPress={() => router.push('/(app)/services/new')} />}>
      <ScrollView>
        <ListScreenHeader title="Servicios" count={services.length} />
        <SearchInputBar placeholder="Buscar servicios..." />
        <FilterBar
          filters={['Todos', 'Activos', 'Inactivos']}
          selected={filter}
          onSelect={setFilter}
        />
        {visible.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No hay servicios para mostrar.</Text>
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

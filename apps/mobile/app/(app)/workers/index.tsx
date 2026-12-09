import { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeWorkers, setWorkerActive } from '../../../src/workers/workerRepository';
import {
  fetchWorkerLinkStatus,
  type WorkerLinkState,
} from '../../../src/workers/workerLinkRepository';
import type { WorkerModel } from '../../../src/database/models';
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
import { createStyles, useTheme } from '../../../src/theme';
import { NavIcon, type NavIconName } from '../../../src/components/atoms';

/** Pantalla 9 — Trabajadores, Lista (§8.5). Conectada a datos reales. */
export default function WorkersListScreen() {
  const { profile, syncNow, requestSync } = useAuth();
  const styles = useStyles();
  const { palette } = useTheme();
  const [menu, setMenu] = useState<{ worker: WorkerModel; anchor: RowAnchor } | null>(null);
  const [filter, setFilter] = useState('Todos');
  const [query, setQuery] = useState('');
  // Estado de vinculación desde el servidor. Sin conexión conserva el último estado cargado;
  // el cartel de "Sin sincronizar" ya indica que puede no estar al día.
  const [links, setLinks] = useState<Record<string, WorkerLinkState>>({});

  useFocusEffect(
    useCallback(() => {
      requestSync();
      if (!profile) return;
      let alive = true;
      fetchWorkerLinkStatus(profile)
        .then((status) => alive && setLinks(status))
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [profile, requestSync])
  );

  const { value: workers, loaded: workersLoaded } = useObservableLoaded(
    () => (profile ? observeWorkers(profile) : undefined),
    [profile?.id],
    [] as WorkerModel[],
  );

  const visible = useMemo(() => {
    const byStatus =
      filter === 'Activos'
        ? workers.filter((w) => w.isActive)
        : filter === 'Inactivos'
          ? workers.filter((w) => !w.isActive)
          : workers;
    const term = normalizeText(query.trim());
    return term ? byStatus.filter((w) => normalizeText(w.name).includes(term)) : byStatus;
  }, [workers, filter, query]);

  return (
    <AppScreen fab={<FabButton onPress={() => router.push('/(app)/workers/new')} />}>
      <ScrollView>
        <SyncNotice />
        <ListScreenHeader
          title="Trabajadores"
          count={workers.length}
          countLabel={workers.length === 1 ? 'trabajador' : 'trabajadores'}
        />
        <SearchInputBar placeholder="Buscar trabajadores..." value={query} onChangeText={setQuery} />
        <FilterBar
          filters={['Todos', 'Activos', 'Inactivos']}
          selected={filter}
          onSelect={setFilter}
        />
        <View style={styles.legend} accessibilityLabel="Leyenda de vinculación">
          <LegendItem icon="link-outline" color={palette.brandPrimary} label="Vinculado" />
          <LegendItem icon="time-outline" color={palette.accentWarm} label="Código pendiente" />
          <LegendItem icon="unlink-outline" color={palette.textMuted} label="Sin vincular" />
        </View>
        {!workersLoaded ? null : workers.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Aún no tienes trabajadores. Agrega el primero con +.</Text>
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {query.trim()
                ? 'Ningún trabajador coincide con la búsqueda.'
                : filter === 'Activos'
                  ? 'No hay trabajadores activos.'
                  : 'No hay trabajadores inactivos.'}
            </Text>
          </View>
        ) : (
          visible.map((w) => {
            const link = links[w.id];
            const badge = !link
              ? undefined
              : link.isLinked
                ? { icon: 'link-outline' as const, label: 'Vinculado', tone: 'positive' as const }
                : link.hasPendingCode
                  ? { icon: 'time-outline' as const, label: 'Código pendiente', tone: 'pending' as const }
                  : { icon: 'unlink-outline' as const, label: 'Sin vincular', tone: 'neutral' as const };
            return (
              <ListItem
                key={w.id}
                avatar={{ name: w.name }}
                title={w.name}
                subtitle={w.phone ?? 'Sin teléfono'}
                inactive={!w.isActive}
                badge={badge}
                onMenu={(anchor) => setMenu({ worker: w, anchor })}
              />
            );
          })
        )}
      </ScrollView>
      <RowActionMenu
        anchor={menu?.anchor ?? null}
        onClose={() => setMenu(null)}
        actions={
          menu && profile
            ? [
                { label: 'Editar', onPress: () => router.push(`/(app)/workers/${menu.worker.id}/edit`) },
                {
                  label: menu.worker.isActive ? 'Desactivar' : 'Activar',
                  onPress: () =>
                    void setWorkerActive(profile, menu.worker.id, !menu.worker.isActive)
                      .then(() => syncNow())
                      .catch(() => Alert.alert('No se pudo cambiar el estado', 'Intenta de nuevo.')),
                },
                ...(links[menu.worker.id]?.isLinked
                  ? [
                      {
                        label: 'Desvincular',
                        destructive: true,
                        onPress: () => router.push(`/(app)/workers/${menu.worker.id}/unlink`),
                      },
                    ]
                  : []),
                {
                  label: 'Eliminar',
                  destructive: true,
                  onPress: () => router.push(`/(app)/workers/${menu.worker.id}/delete`),
                },
              ]
            : []
        }
      />
    </AppScreen>
  );
}

function LegendItem({ icon, color, label }: { icon: NavIconName; color: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.legendItem}>
      <NavIcon name={icon} size={16} color={color} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.xs,
  },
  legendText: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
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

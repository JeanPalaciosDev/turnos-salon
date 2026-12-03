import { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeWorkers, setWorkerActive } from '../../../src/workers/workerRepository';
import type { WorkerModel } from '../../../src/database/models';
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

/** Pantalla 9 — Trabajadores, Lista (§8.5). Conectada a datos reales. */
export default function WorkersListScreen() {
  const { profile, syncNow } = useAuth();
  const styles = useStyles();
  const [menu, setMenu] = useState<{ worker: WorkerModel; anchor: RowAnchor } | null>(null);
  const [filter, setFilter] = useState('Todos');

  const workers = useObservable(
    () => (profile ? observeWorkers(profile) : undefined),
    [profile?.id],
    [] as WorkerModel[],
  );

  const visible = useMemo(() => {
    if (filter === 'Activos') return workers.filter((w) => w.isActive);
    if (filter === 'Inactivos') return workers.filter((w) => !w.isActive);
    return workers;
  }, [workers, filter]);

  return (
    <AppScreen fab={<FabButton onPress={() => router.push('/(app)/workers/new')} />}>
      <ScrollView>
        <ListScreenHeader title="Trabajadores" count={workers.length} />
        <SearchInputBar placeholder="Buscar trabajadores..." />
        <FilterBar
          filters={['Todos', 'Activos', 'Inactivos']}
          selected={filter}
          onSelect={setFilter}
        />
        {visible.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No hay trabajadores para mostrar.</Text>
          </View>
        ) : (
          visible.map((w) => (
            <ListItem
              key={w.id}
              avatar={{ name: w.name }}
              title={w.name}
              subtitle={w.phone ?? 'Sin teléfono'}
              inactive={!w.isActive}
              onMenu={(anchor) => setMenu({ worker: w, anchor })}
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
                { label: 'Editar', onPress: () => router.push(`/(app)/workers/${menu.worker.id}/edit`) },
                {
                  label: menu.worker.isActive ? 'Desactivar' : 'Activar',
                  onPress: () =>
                    void setWorkerActive(profile, menu.worker.id, !menu.worker.isActive)
                      .then(() => syncNow())
                      .catch(() => Alert.alert('No se pudo cambiar el estado', 'Intenta de nuevo.')),
                },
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

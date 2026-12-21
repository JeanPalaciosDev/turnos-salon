import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { type SyncStatus, useAuth } from '../auth/AuthProvider';
import { createStyles, useTheme } from '../theme';
import { NavIcon } from './atoms';

// Un sync rápido no muestra nada; uno que sí se muestra queda visible un mínimo para no parpadear.
const SHOW_DELAY_MS = 400;
const MIN_VISIBLE_MS = 600;

/**
 * true mientras `active`, pero solo si dura más de SHOW_DELAY_MS, y entonces al menos
 * MIN_VISIBLE_MS. Así una ráfaga de syncs cortos no enciende y apaga el indicador.
 */
function useSteadyFlag(active: boolean): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (active === visible) return;
    const wait = active
      ? SHOW_DELAY_MS
      : Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current));
    const timer = setTimeout(() => {
      if (active) shownAt.current = Date.now();
      setVisible(active);
    }, wait);
    return () => clearTimeout(timer);
  }, [active, visible]);

  return visible;
}

/**
 * Indicador de sincronización del encabezado. Ocupa un espacio fijo, así que aparecer o
 * desaparecer no mueve nada de la pantalla:
 * - spinner mientras sincroniza (solo si tarda);
 * - nube tachada si el último sync falló: los datos siguen guardados en el teléfono y al
 *   tocarla se reintenta.
 */
export function SyncIndicator() {
  const styles = useStyles();
  const { palette } = useTheme();
  const { syncStatus, syncNow } = useAuth();
  const spinning = useSteadyFlag(syncStatus === 'syncing');

  // Último estado terminado: al reintentar tras un error, la nube sigue a la vista hasta que
  // aparece el spinner (si no, el espacio quedaría vacío un instante).
  const lastSettled = useRef<SyncStatus>(syncStatus);
  useEffect(() => {
    if (syncStatus !== 'syncing') lastSettled.current = syncStatus;
  }, [syncStatus]);
  const failed =
    syncStatus === 'error' || (syncStatus === 'syncing' && lastSettled.current === 'error');

  return (
    <View style={styles.slot}>
      {spinning ? (
        <View pointerEvents="none" accessible accessibilityLabel="Sincronizando">
          <ActivityIndicator size="small" color={palette.textMuted} />
        </View>
      ) : failed ? (
        <Pressable
          onPress={() => void syncNow()}
          disabled={syncStatus === 'syncing'}
          accessibilityRole="button"
          accessibilityLabel="Sin sincronizar. Tus datos están guardados. Toca para reintentar."
          hitSlop={10}
        >
          <NavIcon name="cloud-offline-outline" size={22} color={palette.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createStyles(() => ({
  slot: {
    width: 28,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));

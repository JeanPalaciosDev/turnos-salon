import { Pressable, View } from 'react-native';

import { useAuth } from '../../auth/AuthProvider';
import { createStyles, useTheme } from '../../theme';
import { AppText, NavIcon } from '../atoms';

interface ListScreenHeaderProps {
  title: string;
  count?: number;
  /** Texto que acompaña al contador, p. ej. "clientes" (el llamador resuelve singular/plural). */
  countLabel?: string;
}

/** Cabecera de listado. Incluye un botón de recarga que fuerza el pull desde el servidor. */
export function ListScreenHeader({ title, count, countLabel }: ListScreenHeaderProps) {
  const styles = useStyles();
  const { palette } = useTheme();
  const { syncNow, syncStatus } = useAuth();
  const syncing = syncStatus === 'syncing';

  return (
    <View style={styles.container}>
      <AppText variant="display">{title}</AppText>
      {count !== undefined ? (
        <AppText variant="small" tone="muted">{countLabel ? `${count} ${countLabel}` : count}</AppText>
      ) : null}
      <View style={styles.spacer} />
      <Pressable
        onPress={() => void syncNow()}
        disabled={syncing}
        accessibilityRole="button"
        accessibilityLabel="Recargar desde el servidor"
        hitSlop={8}
        style={styles.reload}
      >
        <NavIcon name="reload" size={20} color={palette.textMuted} />
      </Pressable>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.sm,
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.lg,
  },
  spacer: {
    flex: 1,
  },
  reload: {
    padding: t.spacing.xs,
  },
}));

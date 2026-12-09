import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '../../auth/AuthProvider';
import { createStyles, useTheme } from '../../theme';
import { NavIcon } from '../atoms';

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
      <Text style={styles.title}>{title}</Text>
      {count !== undefined ? (
        <Text style={styles.count}>{countLabel ? `${count} ${countLabel}` : count}</Text>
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
  title: {
    fontSize: t.typeScale.display.fontSize,
    lineHeight: t.typeScale.display.lineHeight,
    fontFamily: t.typeScale.display.fontFamily,
    color: t.palette.textPrimary,
  },
  count: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textMuted,
  },
  spacer: {
    flex: 1,
  },
  reload: {
    padding: t.spacing.xs,
  },
}));

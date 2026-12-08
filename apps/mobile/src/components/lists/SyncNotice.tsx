import React from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '../../auth/AuthProvider';
import { createStyles } from '../../theme';
import { LinkText } from '../atoms/LinkText';

/**
 * Franja de una línea arriba de la pantalla cuando la última sincronización falló.
 * Los datos siguen visibles porque viven en la base local; la franja solo indica
 * que pueden no estar al día. No ocupa espacio cuando todo está sincronizado.
 */
export function SyncNotice() {
  const { syncStatus, syncNow } = useAuth();
  const styles = useStyles();

  if (syncStatus !== 'error' && syncStatus !== 'syncing') {
    return null;
  }

  const syncing = syncStatus === 'syncing';

  return (
    <View style={styles.bar} accessibilityRole="alert">
      <Text style={styles.text} numberOfLines={1}>
        {syncing ? 'Sincronizando…' : 'Sin sincronizar · datos guardados'}
      </Text>
      {syncing ? null : <LinkText label="Reintentar" onPress={() => void syncNow()} />}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: t.spacing.xl,
    marginBottom: t.spacing.sm,
    paddingVertical: t.spacing.xs,
    paddingHorizontal: t.spacing.md,
    minHeight: 36,
    borderRadius: t.radius.control,
    backgroundColor: t.palette.bgSunken,
    gap: t.spacing.sm,
  },
  text: {
    flexShrink: 1,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
}));

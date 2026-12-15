import React from 'react';
import { Text, View } from 'react-native';

import type { AppointmentStatus } from '@turnos/core';

import { statusColors, statusLabel } from '../../appointments/status';
import { createStyles, useTheme } from '../../theme';

interface StatusChipProps {
  status: AppointmentStatus;
  /** Agrega borde de 1px del color del estado. */
  active?: boolean;
}

export function StatusChip({ status, active = false }: StatusChipProps) {
  const styles = useStyles();
  const { palette } = useTheme();
  const { border, bg } = statusColors(palette, status);

  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: bg },
        active && { borderWidth: 1, borderColor: border },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: border }]} />
      <Text style={styles.label}>{statusLabel(status)}</Text>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: t.radius.pill,
    paddingHorizontal: t.spacing.md,
    paddingVertical: t.spacing.xs,
    gap: t.spacing.xs,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  // La etiqueta usa textPrimary y no el color del estado: ese color sobre el
  // fondo tenue del mismo estado daba hasta 2,44:1, muy por debajo del 4,5:1
  // que pide design.md §2.4. La identidad del estado la sostiene el punto de
  // color, que no transporta texto.
  label: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textPrimary,
  },
}));

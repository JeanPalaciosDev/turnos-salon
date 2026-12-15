import React from 'react';
import { Text, View } from 'react-native';

import type { AppointmentStatus } from '@turnos/core';

import { statusColors, statusIcon, statusLabel } from '../../appointments/status';
import { createStyles, useTheme } from '../../theme';

interface DetailStatusBannerProps {
  status: AppointmentStatus;
}

export function DetailStatusBanner({ status }: DetailStatusBannerProps) {
  const styles = useStyles();
  const theme = useTheme();
  const { border, bg } = statusColors(theme.palette, status);

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: bg,
          borderLeftColor: border,
        },
      ]}
    >
      <Text style={styles.label}>
        {statusIcon(status)} {statusLabel(status)}
      </Text>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  banner: {
    borderLeftWidth: 4,
    borderRadius: t.radius.card,
    paddingVertical: t.spacing.lg,
    paddingHorizontal: t.spacing.xl,
    marginHorizontal: t.spacing.xl,
    marginVertical: t.spacing.md,
  },
  // Igual que StatusChip: el color del estado vive en el borde, no en el texto.
  // Ese color sobre su propio fondo tenue caía a 2,44:1.
  label: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
}));

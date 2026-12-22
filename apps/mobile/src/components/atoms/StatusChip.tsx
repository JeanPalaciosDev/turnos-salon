import { View } from 'react-native';

import type { AppointmentStatus } from '@turnos/core';

import { statusColors, statusLabel } from '../../appointments/status';
import { createStyles, useTheme } from '../../theme';
import { AppText } from './AppText';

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
      <AppText variant="small">{statusLabel(status)}</AppText>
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
}));

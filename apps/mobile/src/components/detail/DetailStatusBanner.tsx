import { Pressable, Text } from 'react-native';

import type { AppointmentStatus } from '@turnos/core';

import { statusColors, statusIcon, statusLabel } from '../../appointments/status';
import { createStyles, useTheme } from '../../theme';
import { NavIcon } from '../atoms';

interface DetailStatusBannerProps {
  status: AppointmentStatus;
  /** Si viene, el banner es un desplegable: al tocarlo se elige otro estado. */
  onPress?: () => void;
}

export function DetailStatusBanner({ status, onPress }: DetailStatusBannerProps) {
  const styles = useStyles();
  const theme = useTheme();
  const { border, bg } = statusColors(theme.palette, status);
  const label = statusLabel(status);

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.banner,
        { backgroundColor: bg, borderLeftColor: border },
        pressed && styles.pressed,
      ]}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={onPress ? `Estado: ${label}. Cambiar estado` : `Estado: ${label}`}
    >
      <Text style={styles.label}>
        {statusIcon(status)} {label}
      </Text>
      {onPress ? <NavIcon name="chevron-down" size={20} /> : null}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: t.spacing.md,
    borderLeftWidth: 4,
    borderRadius: t.radius.card,
    paddingVertical: t.spacing.lg,
    paddingHorizontal: t.spacing.xl,
    marginHorizontal: t.spacing.xl,
    marginVertical: t.spacing.md,
  },
  pressed: { opacity: 0.8 },
  // Igual que StatusChip: el color del estado vive en el borde, no en el texto.
  // Ese color sobre su propio fondo tenue caía a 2,44:1.
  label: {
    flex: 1,
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
}));

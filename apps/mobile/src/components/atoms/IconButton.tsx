import type { ReactNode } from 'react';
import { Pressable, Text } from 'react-native';

import { createStyles } from '../../theme';

interface IconButtonProps {
  /** Un carácter ("✕") o un icono ya armado (`NavIcon`). */
  icon: ReactNode;
  onPress?: () => void;
  variant?: 'default' | 'danger';
  /** Lo que lee el lector de pantalla: el ícono solo no dice qué hace. */
  accessibilityLabel?: string;
}

export function IconButton({ icon, onPress, variant = 'default', accessibilityLabel }: IconButtonProps) {
  const styles = useStyles();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      // Se dibuja de 36px (tamaño del diseño) con área pulsable de 44px.
      hitSlop={4}
    >
      {typeof icon === 'string' ? (
        <Text style={[styles.icon, variant === 'danger' && styles.iconDanger]}>{icon}</Text>
      ) : (
        icon
      )}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  base: {
    width: 36,
    height: 36,
    borderRadius: t.radius.control,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    backgroundColor: t.palette.bgSunken,
  },
  icon: {
    fontSize: 16,
    color: t.palette.textSecondary,
  },
  iconDanger: {
    color: t.palette.statusCancelledBorder,
  },
}));

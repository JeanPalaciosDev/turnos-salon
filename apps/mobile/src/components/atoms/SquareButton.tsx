import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { createStyles } from '../../theme';

interface SquareButtonProps {
  /** Lo que lee el lector de pantalla: el ícono solo no dice qué hace. */
  accessibilityLabel: string;
  onPress: () => void;
  children: ReactNode;
  /** filled: con fondo y borde (encabezados). plain: solo se marca al presionar. */
  variant?: 'filled' | 'plain';
  size?: number;
  hitSlop?: number;
  disabled?: boolean;
  /** Atenúa el botón deshabilitado. */
  dimmed?: boolean;
}

/** Botón cuadrado de un solo ícono: volver, inicio, menú, flechas de período, recargar. */
export function SquareButton({
  accessibilityLabel,
  onPress,
  children,
  variant = 'filled',
  size = 44,
  hitSlop,
  disabled = false,
  dimmed = false,
}: SquareButtonProps) {
  const styles = useStyles();
  const filled = variant === 'filled';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        { width: size, height: size },
        filled && styles.filled,
        pressed && (filled ? styles.filledPressed : styles.plainPressed),
        dimmed && styles.dimmed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      hitSlop={hitSlop}
    >
      {children}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: t.radius.control },
  filled: { backgroundColor: t.palette.bgSunken, borderWidth: 1, borderColor: t.palette.borderSubtle },
  filledPressed: { backgroundColor: t.palette.borderSubtle },
  plainPressed: { backgroundColor: t.palette.bgSunken },
  dimmed: { opacity: 0.3 },
}));

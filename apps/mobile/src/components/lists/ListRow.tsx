import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { createStyles } from '../../theme';

interface ListRowProps {
  children: ReactNode;
  /** Con esta prop la fila es un botón y se marca al presionar. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Fila de un listado a todo el ancho: contenido en línea, fondo de superficie y línea debajo. */
export function ListRow({ children, onPress, style }: ListRowProps) {
  const styles = useStyles();
  if (!onPress) return <View style={[styles.row, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, style, pressed && styles.pressed]}
      accessibilityRole="button"
    >
      {children}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSurface,
  },
  pressed: { backgroundColor: t.palette.bgSunken },
}));

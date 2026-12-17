import { Children, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { createStyles } from '../../theme';
import { NavIcon } from '../atoms';

interface FormFooterProps {
  /**
   * Botones del pie, en UNA sola fila y con el mismo ancho. Orden: el secundario ("Cancelar")
   * a la izquierda y el principal a la derecha. Más de dos acciones van al ⋯.
   */
  children: ReactNode;
  /** Muestra un botón ⋯ al final de la fila; abre las acciones secundarias. */
  onMore?: () => void;
  moreDisabled?: boolean;
  moreLabel?: string;
}

/**
 * Pie de acciones fijo de las pantallas (regla del sistema): una sola fila de botones, borde
 * superior, márgenes y espacio inferior iguales en todas. Las pantallas no lo envuelven en otro
 * contenedor con padding: eso angosta los botones.
 */
export function FormFooter({
  children,
  onMore,
  moreDisabled = false,
  moreLabel = 'Más acciones',
}: FormFooterProps) {
  const styles = useStyles();

  return (
    <View style={styles.footer}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={styles.slot}>
          {child}
        </View>
      ))}
      {onMore ? (
        <Pressable
          onPress={onMore}
          disabled={moreDisabled}
          style={({ pressed }) => [styles.more, pressed && styles.morePressed]}
          accessibilityRole="button"
          accessibilityLabel={moreLabel}
        >
          <NavIcon name="ellipsis-horizontal" size={22} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  footer: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: t.spacing.sm,
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.xl,
    paddingBottom: t.spacing.lg,
    borderTopWidth: 1,
    borderTopColor: t.palette.borderSubtle,
  },
  // Cada botón ocupa una parte igual de la fila.
  slot: { flex: 1 },
  // Mismo alto que Button (48) y el borde de su variante "secondary".
  more: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: t.radius.control,
    borderWidth: 1,
    borderColor: t.palette.borderStrong,
  },
  morePressed: { backgroundColor: t.palette.bgSunken },
}));

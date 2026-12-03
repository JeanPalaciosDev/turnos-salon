import React from 'react';
import { Dimensions, Modal, Pressable, Text, View } from 'react-native';

import { createStyles, themedShadow } from '../../theme';

/** Posición en pantalla del botón que abrió el menú (medida con measureInWindow). */
export interface RowAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RowAction {
  label: string;
  onPress: () => void;
  /** Acción que borra o da de baja: se muestra en rojo y resaltada. */
  destructive?: boolean;
}

const ACTION_HEIGHT = 48;
const MENU_WIDTH = 200;
const GAP = 4;

interface RowActionMenuProps {
  /** Botón de tres puntos que abrió el menú; null = cerrado. */
  anchor: RowAnchor | null;
  actions: RowAction[];
  onClose: () => void;
}

/**
 * Menú flotante anclado al botón ⋯ de la fila. Se abre hacia abajo, o hacia arriba
 * si no hay espacio. Tocar fuera lo cierra; cada acción se ejecuta y cierra el menú.
 */
export function RowActionMenu({ anchor, actions, onClose }: RowActionMenuProps) {
  const styles = useStyles();
  const window = Dimensions.get('window');
  const menuHeight = actions.length * ACTION_HEIGHT + 8;

  let top = 0;
  let right = 8;
  if (anchor) {
    const below = anchor.y + anchor.height + GAP;
    const openUp = below + menuHeight > window.height;
    top = openUp ? anchor.y - menuHeight - GAP : below;
    right = Math.max(8, window.width - (anchor.x + anchor.width));
  }

  return (
    <Modal transparent animationType="none" visible={anchor !== null} onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Cerrar menú">
        <View style={[styles.menu, { top, right, width: MENU_WIDTH }]}>
          {actions.map((action) => (
            <Pressable
              key={action.label}
              onPress={() => {
                onClose();
                action.onPress();
              }}
              style={({ pressed }) => [
                styles.action,
                action.destructive && styles.actionDestructive,
                pressed && styles.actionPressed,
              ]}
              accessibilityRole="button"
            >
              <Text style={[styles.actionText, action.destructive && styles.actionTextDestructive]}>
                {action.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

const useStyles = createStyles((t) => ({
  backdrop: {
    flex: 1,
  },
  menu: {
    position: 'absolute',
    backgroundColor: t.palette.bgSurface,
    borderRadius: t.radius.card,
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    padding: t.spacing.xs,
    ...themedShadow(t, 'modal'),
  },
  action: {
    height: ACTION_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: t.spacing.md,
    borderRadius: t.radius.control,
  },
  actionPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  actionDestructive: {
    backgroundColor: t.palette.statusCancelledBg,
  },
  actionTextDestructive: {
    color: t.palette.statusCancelledBorder,
  },
  actionText: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
}));

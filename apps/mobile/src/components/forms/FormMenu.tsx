import { type ReactElement } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createStyles, themedShadow, useTheme } from '../../theme';
import { NavIcon, type NavIconName } from '../atoms';

/** Acción del menú ⋯ de un formulario (configurar, vincular, eliminar…). */
export interface FormMenuAction {
  label: string;
  icon: NavIconName;
  onPress: () => void;
  /** Acción destructiva: va al final, separada y en el color de peligro. */
  danger?: boolean;
  disabled?: boolean;
}

/** Alto de FormHeaderRow: el menú se abre justo debajo del encabezado. */
export const FORM_HEADER_HEIGHT = 60;

interface FormMenuProps {
  visible: boolean;
  actions: readonly FormMenuAction[];
  onClose: () => void;
}

/**
 * Menú desplegable anclado arriba a la derecha, bajo el botón ⋯ del encabezado. Saca del pie
 * las acciones secundarias para que el teclado no tape los campos (solo queda Guardar).
 * En nativo va en un <Modal> transparente (como SideNav); en web, con Views absolutas.
 */
export function FormMenu({ visible, actions, onClose }: FormMenuProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  if (!visible) return null;

  const top = (Platform.OS === 'web' ? 0 : insets.top) + FORM_HEADER_HEIGHT - 4;

  const content = (
    <Pressable style={styles.overlay} onPress={onClose} accessibilityLabel="Cerrar menú">
      <View style={[styles.panel, { top }]} accessibilityRole="menu">
        <MenuActionList actions={actions} onClose={onClose} />
      </View>
    </Pressable>
  );

  const wrap = (node: ReactElement) =>
    Platform.OS === 'web' ? (
      node
    ) : (
      <Modal transparent animationType="fade" statusBarTranslucent visible onRequestClose={onClose}>
        {node}
      </Modal>
    );

  return wrap(content);
}

/**
 * Filas de un menú de acciones: las comunes arriba y las destructivas al final, separadas y en el
 * color de peligro. Cada fila cierra el menú antes de ejecutar su acción. La usan el menú ⋯ del
 * encabezado (FormMenu) y las hojas de acciones (p. ej. Cierre del día).
 */
export function MenuActionList({ actions, onClose }: { actions: readonly FormMenuAction[]; onClose: () => void }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const regular = actions.filter((a) => !a.danger);
  const danger = actions.filter((a) => a.danger);

  const renderRow = (action: FormMenuAction) => {
    const color = action.danger ? palette.statusCancelledBorder : palette.textPrimary;
    return (
      <Pressable
        key={action.label}
        disabled={action.disabled}
        onPress={() => {
          onClose();
          action.onPress();
        }}
        style={({ pressed }) => [
          styles.row,
          pressed && (action.danger ? styles.rowDangerPressed : styles.rowPressed),
          action.disabled && styles.rowDisabled,
        ]}
        accessibilityRole="menuitem"
        accessibilityState={{ disabled: action.disabled }}
      >
        <NavIcon name={action.icon} size={20} color={color} />
        <Text style={[styles.label, { color }]}>{action.label}</Text>
      </Pressable>
    );
  };

  return (
    <>
      {regular.map(renderRow)}
      {regular.length > 0 && danger.length > 0 ? <View style={styles.divider} /> : null}
      {danger.map(renderRow)}
    </>
  );
}

const useStyles = createStyles((t) => ({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 10 },
  panel: {
    position: 'absolute',
    right: t.spacing.md,
    minWidth: 220,
    paddingVertical: t.spacing.xs,
    backgroundColor: t.palette.bgSurface,
    borderRadius: t.radius.card,
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    ...themedShadow(t, 'panel'),
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingHorizontal: t.spacing.lg,
  },
  rowPressed: { backgroundColor: t.palette.bgSunken },
  rowDangerPressed: { backgroundColor: t.palette.statusCancelledBg },
  rowDisabled: { opacity: 0.4 },
  label: {
    flex: 1,
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
  },
  divider: {
    height: 1,
    backgroundColor: t.palette.borderSubtle,
    marginVertical: t.spacing.xs,
  },
}));

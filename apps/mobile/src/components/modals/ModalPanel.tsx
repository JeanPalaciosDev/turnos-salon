import { type ReactNode } from 'react';
import { Modal, Platform, Pressable } from 'react-native';

import { createStyles, themedShadow } from '../../theme';

interface ModalPanelProps {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  /** bottom: hoja desde abajo (por defecto). center: popover centrado en la pantalla. */
  placement?: 'bottom' | 'center';
  /**
   * El panel ES la ruta (presentation: 'transparentModal'): se dibuja sin <Modal>. Obligatorio si
   * desde el panel se navega a otra pantalla (ver PickerScreen).
   */
  inRoute?: boolean;
}

/**
 * Base de los modales-buscadores: overlay + panel inferior (bottom sheet) o, con
 * placement="center", un popover centrado. En nativo se monta en un <Modal> de
 * react-native para cubrir toda la pantalla sin depender del contenedor padre; en
 * web usa Views normales porque un <Modal> anidado en una ruta modal rompe el
 * foco/aria-hidden. Con `inRoute` también usa Views en nativo.
 */
export function ModalPanel({
  visible,
  onClose,
  children,
  placement = 'bottom',
  inRoute = false,
}: ModalPanelProps) {
  const styles = useStyles();

  if (!visible) return null;

  const centered = placement === 'center';

  const sheet = (
    <Pressable style={[styles.overlay, centered && styles.overlayCenter]} onPress={onClose}>
      <Pressable
        style={[styles.panel, centered && styles.panelCenter]}
        onPress={(e) => e.stopPropagation()}
      >
        {children}
      </Pressable>
    </Pressable>
  );

  if (inRoute || Platform.OS === 'web') return sheet;

  return (
    <Modal
      transparent
      animationType='none'
      statusBarTranslucent
      visible
      onRequestClose={onClose}
    >
      {sheet}
    </Modal>
  );
}

const useStyles = createStyles((t) => ({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: t.palette.overlayModal,
  },
  overlayCenter: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: t.spacing.xl,
  },
  panel: {
    backgroundColor: t.palette.bgSurface,
    borderTopLeftRadius: t.radius.modal,
    borderTopRightRadius: t.radius.modal,
    maxHeight: '80%',
    paddingTop: t.spacing.xl,
    paddingHorizontal: t.spacing.xl,
    paddingBottom: t.spacing.xxl,
    ...themedShadow(t, 'modal'),
  },
  panelCenter: {
    width: '100%',
    maxWidth: 360,
    maxHeight: undefined,
    borderRadius: t.radius.modal,
  },
}));

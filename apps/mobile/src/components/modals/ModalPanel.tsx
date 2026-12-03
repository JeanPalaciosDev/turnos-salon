import React from 'react';
import { Modal, Platform, Pressable } from 'react-native';

import { createStyles, themedShadow } from '../../theme';

interface ModalPanelProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** bottom: hoja desde abajo (por defecto). center: popover centrado en la pantalla. */
  placement?: 'bottom' | 'center';
}

/**
 * Base de los modales-buscadores: overlay + panel inferior (bottom sheet) o, con
 * placement="center", un popover centrado. En nativo se monta en un <Modal> de
 * react-native para cubrir toda la pantalla sin depender del contenedor padre; en
 * web usa Views normales porque un <Modal> anidado en una ruta modal rompe el
 * foco/aria-hidden.
 */
export function ModalPanel({ visible, onClose, children, placement = 'bottom' }: ModalPanelProps) {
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

  if (Platform.OS === 'web') return sheet;

  return (
    <Modal
      transparent
      animationType={centered ? 'none' : 'fade'}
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

import { View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText, Button } from '../atoms';
import { ModalPanel } from './ModalPanel';

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" para borrar (por defecto); "primary" para una confirmación que no destruye. */
  confirmVariant?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Modal de confirmación reutilizable para eliminar servicio, trabajador,
 * cliente o turno. Solo cambia el copy.
 */
export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Eliminar',
  cancelLabel = 'Cancelar',
  confirmVariant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const styles = useStyles();

  return (
    <ModalPanel visible={visible} onClose={onCancel} placement="center">
      <View style={styles.content}>
        <AppText variant="h2">{title}</AppText>
        <AppText tone="secondary">{message}</AppText>
        <View style={styles.actions}>
          <Button variant={confirmVariant} label={confirmLabel} onPress={onConfirm} />
          <Button variant="secondary" label={cancelLabel} onPress={onCancel} />
        </View>
      </View>
    </ModalPanel>
  );
}

const useStyles = createStyles((t) => ({
  content: {
    gap: t.spacing.lg,
  },
  actions: {
    gap: t.spacing.sm,
  },
}));

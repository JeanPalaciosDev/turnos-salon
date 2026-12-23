import { Pressable, Text, View } from 'react-native';
import type { AppointmentStatus } from '@turnos/core';

import { APPOINTMENT_STATUS_ORDER, statusColors, statusIcon, statusLabel } from '../../appointments/status';
import { createStyles, useTheme } from '../../theme';
import { AppText, Divider } from '../atoms';
import { ModalPanel, PickerModalHeader } from '../modals';

/** Estados elegibles; Cancelado va aparte, separado del resto. */
const OPTIONS = APPOINTMENT_STATUS_ORDER.filter((s) => s !== 'cancelled');

interface StatusPopoverProps {
  visible: boolean;
  /** Contexto del turno, p. ej. "Test 1 · 18:10–18:20". */
  subtitle: string;
  current: AppointmentStatus;
  onSelect: (status: AppointmentStatus) => void;
  onClose: () => void;
  /** Estados que esta persona puede poner; por defecto, todos. El actual siempre se ve. */
  canSelect?: (status: AppointmentStatus) => boolean;
  /** Aclaración bajo el título, p. ej. por qué faltan estados. */
  note?: string;
}

/**
 * Popover para cambiar el estado de un turno desde la agenda. Filas de altura
 * fija, glifo y color de estado, marca junto a la opción actual y Cancelado
 * separado del resto.
 */
export function StatusPopover({ visible, subtitle, current, onSelect, onClose, canSelect = () => true, note }: StatusPopoverProps) {
  const styles = useStyles();
  const { palette } = useTheme();

  const renderRow = (status: AppointmentStatus) => {
    const selected = status === current;
    const color = statusColors(palette, status).border;
    const label = statusLabel(status);
    return (
      <Pressable
        key={status}
        onPress={() => {
          onSelect(status);
          onClose();
        }}
        style={({ pressed }) => [
          styles.row,
          selected && { backgroundColor: `${color}26`, borderRadius: 12 },
          pressed && styles.rowPressed,
        ]}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
      >
        <View style={[styles.dot, { borderColor: color }]}>
          <Text style={styles.icon}>{statusIcon(status)}</Text>
        </View>
        <Text style={[styles.label, status === 'cancelled' && { color }]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <ModalPanel visible={visible} onClose={onClose} placement="center">
      <PickerModalHeader title="Cambiar estado" subtitle={subtitle} onClose={onClose} compact />
      {note ? (
        <AppText variant="small" tone="secondary">
          {note}
        </AppText>
      ) : null}
      {OPTIONS.filter((status) => status === current || canSelect(status)).map(renderRow)}
      {canSelect('cancelled') ? (
        <>
          <Divider spaced />
          {renderRow('cancelled')}
        </>
      ) : null}
    </ModalPanel>
  );
}

const useStyles = createStyles((t) => ({
  // Padding horizontal + margen negativo: el fondo del seleccionado tiene aire
  // alrededor del círculo, sin desplazar el ícono respecto al encabezado.
  row: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingHorizontal: t.spacing.md,
    marginHorizontal: -t.spacing.md,
  },
  rowPressed: { backgroundColor: t.palette.bgSunken },
  dot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { fontSize: 18, lineHeight: 22, color: t.palette.textPrimary },
  label: {
    flex: 1,
    ...t.typeScale.body,
    color: t.palette.textPrimary,
  },
}));

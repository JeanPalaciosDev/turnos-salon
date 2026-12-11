import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { AppointmentStatus } from '@turnos/core';

import { createStyles, useTheme } from '../../theme';
import { ModalPanel } from '../modals/ModalPanel';

/** Mismos glifos y colores que AppointmentCard, para que el selector y la tarjeta coincidan. */
const OPTIONS: {
  key: AppointmentStatus;
  label: string;
  icon: string;
  color: 'statusConfirmedBorder' | 'statusPendingBorder' | 'statusActiveBorder' | 'statusDoneBorder' | 'statusNoshowBorder' | 'statusCancelledBorder';
}[] = [
  { key: 'created', label: 'Creado', icon: '○', color: 'statusConfirmedBorder' },
  { key: 'pending', label: 'Pendiente', icon: '⏱', color: 'statusPendingBorder' },
  { key: 'in_progress', label: 'En curso', icon: '●', color: 'statusActiveBorder' },
  { key: 'done', label: 'Finalizado', icon: '✓', color: 'statusDoneBorder' },
  { key: 'no_show', label: 'Ausente', icon: '⊘', color: 'statusNoshowBorder' },
];

const CANCELLED = {
  key: 'cancelled' as AppointmentStatus,
  label: 'Cancelado',
  icon: '✕',
  color: 'statusCancelledBorder' as const,
};

interface StatusPopoverProps {
  visible: boolean;
  /** Contexto del turno, p. ej. "Test 1 · 18:10–18:20". */
  subtitle: string;
  current: AppointmentStatus;
  onSelect: (status: AppointmentStatus) => void;
  onClose: () => void;
  /** Si es false oculta "Cancelado" (el trabajador no puede cancelar). */
  allowCancel?: boolean;
}

/**
 * Popover para cambiar el estado de un turno desde la agenda. Filas de altura
 * fija, glifo y color de estado, marca junto a la opción actual y Cancelado
 * separado del resto.
 */
export function StatusPopover({ visible, subtitle, current, onSelect, onClose, allowCancel = true }: StatusPopoverProps) {
  const styles = useStyles();
  const { palette } = useTheme();

  const renderRow = (opt: (typeof OPTIONS)[number]) => {
    const selected = opt.key === current;
    const color = palette[opt.color];
    return (
      <Pressable
        key={opt.key}
        onPress={() => {
          onSelect(opt.key);
          onClose();
        }}
        style={({ pressed }) => [
          styles.row,
          selected && { backgroundColor: `${color}26`, borderRadius: 12 },
          pressed && styles.rowPressed,
        ]}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={opt.label}
      >
        <View style={[styles.dot, { borderColor: color }]}>
          <Text style={styles.icon}>{opt.icon}</Text>
        </View>
        <Text style={[styles.label, opt.key === 'cancelled' && { color }]}>{opt.label}</Text>
      </Pressable>
    );
  };

  return (
    <ModalPanel visible={visible} onClose={onClose} placement="center">
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Cambiar estado</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cerrar">
          <Text style={styles.close}>×</Text>
        </Pressable>
      </View>
      {OPTIONS.map(renderRow)}
      {allowCancel ? (
        <>
          <View style={styles.divider} />
          {renderRow(CANCELLED)}
        </>
      ) : null}
    </ModalPanel>
  );
}

const useStyles = createStyles((t) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingBottom: t.spacing.md,
    marginBottom: t.spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
  },
  headerText: { flex: 1, gap: t.spacing.xs },
  title: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  subtitle: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textMuted,
  },
  close: { fontSize: 20, lineHeight: 24, color: t.palette.textMuted, paddingHorizontal: t.spacing.xs },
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
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: t.palette.borderSubtle,
    marginVertical: t.spacing.xs,
  },
}));

import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { createStyles, themedShadow, useTheme } from '../../theme';

export type AppointmentCardStatus =
  | 'confirmed'
  | 'pending'
  | 'active'
  | 'done'
  | 'cancelled'
  | 'noshow';

/** Mapea el status de dominio (6 estados) al de la tarjeta (color e ícono). */
export function toCardStatus(status: string): AppointmentCardStatus {
  switch (status) {
    // 'created' y 'in_progress' compartían el color 'active', así que dos de los
    // seis estados eran indistinguibles. 'created' usa el token confirmed.
    case 'in_progress':
      return 'active';
    case 'pending':
      return 'pending';
    case 'done':
      return 'done';
    case 'no_show':
      return 'noshow';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'confirmed';
  }
}

interface AppointmentCardProps {
  time: string;
  /** Hora de fin; con ella la tarjeta muestra el rango (design.md §4). */
  endTime?: string;
  clientName: string;
  serviceName: string;
  status: AppointmentCardStatus;
  workerName?: string;
  colorIndex?: number;
  onPress?: () => void;
  /** Si se pasa, el bloque de estado es pulsable y abre el cambio de estado. */
  onStatusPress?: () => void;
}

type StatusTokens = {
  border: string;
  bg: string;
};

/**
 * Ícono por estado. design.md §2.4 lo exige: el estado nunca se comunica solo
 * por color, para que sea legible con daltonismo.
 */
const STATUS_ICON: Record<AppointmentCardStatus, string> = {
  // Un glifo distinto por estado: ○ agendado y ● en curso se diferencian por el
  // relleno, y ✓ queda para el turno ya terminado.
  confirmed: '○',
  pending: '⏱',
  active: '●',
  done: '✓',
  cancelled: '✕',
  noshow: '⊘',
};

/** Texto visible del estado: el glifo solo no alcanza para saber qué significa. */
const STATUS_LABEL: Record<AppointmentCardStatus, string> = {
  confirmed: 'Creado',
  pending: 'Pendiente',
  active: 'En curso',
  done: 'Finalizado',
  cancelled: 'Cancelado',
  noshow: 'Ausente',
};

function getStatusTokens(
  palette: ReturnType<typeof useTheme>['palette'],
  status: AppointmentCardStatus
): StatusTokens {
  switch (status) {
    case 'confirmed':
      return { border: palette.statusConfirmedBorder, bg: palette.statusConfirmedBg };
    case 'pending':
      return { border: palette.statusPendingBorder, bg: palette.statusPendingBg };
    case 'active':
      return { border: palette.statusActiveBorder, bg: palette.statusActiveBg };
    case 'done':
      return { border: palette.statusDoneBorder, bg: palette.statusDoneBg };
    case 'cancelled':
      return { border: palette.statusCancelledBorder, bg: palette.statusCancelledBg };
    case 'noshow':
      return { border: palette.statusNoshowBorder, bg: palette.statusNoshowBg };
  }
}

export function AppointmentCard({
  time,
  endTime,
  clientName,
  serviceName,
  status,
  workerName,
  colorIndex = 0,
  onPress,
  onStatusPress,
}: AppointmentCardProps) {
  const styles = useStyles();
  const { palette, personColors, tabularNums } = useTheme();
  const { border, bg } = getStatusTokens(palette, status);
  const personColor = personColors[colorIndex % 3];

  const statusBlock = (
    <>
      <View style={[styles.statusCircle, { borderColor: border }]}>
        <Text style={styles.statusIcon}>{STATUS_ICON[status]}</Text>
      </View>
      <Text style={styles.statusLabel} numberOfLines={1}>
        {STATUS_LABEL[status]}
        {onStatusPress ? ' ▾' : ''}
      </Text>
    </>
  );

  const cardContent = (
    <View
      style={[
        styles.card,
        { backgroundColor: bg, borderLeftColor: border },
        status === 'cancelled' && styles.cancelled,
      ]}
    >
      <View style={styles.info}>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        <Text style={[styles.time, tabularNums as any]} numberOfLines={1}>
          {endTime ? `${time} – ${endTime}` : time}
        </Text>
        <Text style={styles.clientName} numberOfLines={2}>
          {clientName}
        </Text>
        <Text style={styles.serviceName} numberOfLines={1}>
          {serviceName}
        </Text>
        {workerName ? (
          <View style={styles.workerRow}>
            <View style={[styles.personDot, { backgroundColor: personColor }]} />
            <Text style={styles.workerName} numberOfLines={1}>
              {workerName}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.separator} />

      {onStatusPress ? (
        <Pressable
          onPress={onStatusPress}
          hitSlop={8}
          style={({ pressed }) => [styles.statusBox, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Cambiar estado, actual: ${STATUS_LABEL[status]}`}
        >
          {statusBlock}
        </Pressable>
      ) : (
        <View style={styles.statusBox}>{statusBlock}</View>
      )}
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [pressed && styles.pressed]}
        accessibilityRole="button"
      >
        {cardContent}
      </Pressable>
    );
  }

  return cardContent;
}

const useStyles = createStyles((t) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderLeftWidth: 3,
    borderRadius: t.radius.card,
    overflow: 'hidden',
    paddingVertical: t.spacing.md,
    paddingLeft: t.spacing.md,
    paddingRight: t.spacing.sm,
    ...themedShadow(t, 'card'),
  },
  cancelled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.85,
  },
  info: {
    flex: 1,
    gap: 2,
    justifyContent: 'center',
  },
  time: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  clientName: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  serviceName: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textSecondary,
  },
  workerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.xs,
    marginTop: 2,
  },
  personDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  workerName: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  // Barra vertical que separa la información del estado.
  separator: {
    width: 1,
    marginHorizontal: t.spacing.sm,
    backgroundColor: t.palette.borderStrong,
  },
  // Bloque de estado a la derecha: ícono y etiqueta centrados, con área táctil amplia.
  statusBox: {
    width: 92,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  // El ícono va en textPrimary, no en el color del estado: ese color sobre el
  // fondo tenue cae a 2,44:1. Lo que distingue es la FORMA del glifo.
  // Círculo con borde del color del estado (igual que el popover); el glifo llena casi todo.
  statusCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusIcon: {
    fontSize: 28,
    lineHeight: 34,
    color: t.palette.textPrimary,
  },
  statusLabel: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textPrimary,
    textAlign: 'center',
  },
}));

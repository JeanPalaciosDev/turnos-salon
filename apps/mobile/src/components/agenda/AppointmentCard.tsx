import { Pressable, Text, View } from 'react-native';

import type { AppointmentStatus } from '@turnos/core';

import { statusColors, statusIcon, statusLabel } from '../../appointments/status';
import { useFormatTime } from '../../lib/hourFormat';
import { createStyles, themedShadow, useTheme } from '../../theme';
import { AppText } from '../atoms';

/** Servicio del turno y quién lo hace (sin nombre cuando quien mira es ese trabajador). */
export interface AppointmentCardLine {
  serviceName: string;
  workerName?: string;
}

interface AppointmentCardProps {
  /** "HH:mm" (24 h); la tarjeta la muestra en el formato elegido. */
  time: string;
  /** Hora de fin; con ella la tarjeta muestra el rango (design.md §4). */
  endTime?: string;
  clientName: string;
  /** Teléfono del cliente, para distinguir nombres repetidos. El trabajador no lo recibe. */
  clientPhone?: string;
  lines: AppointmentCardLine[];
  /** El trabajador ve solo sus servicios: avisa que en el turno participa alguien más. */
  shared?: boolean;
  status: AppointmentStatus;
  colorIndex?: number;
  onPress?: () => void;
  /** Si se pasa, el bloque de estado es pulsable y abre el cambio de estado. */
  onStatusPress?: () => void;
}

export function AppointmentCard({
  time,
  endTime,
  clientName,
  clientPhone,
  lines,
  shared = false,
  status,
  colorIndex = 0,
  onPress,
  onStatusPress,
}: AppointmentCardProps) {
  const styles = useStyles();
  const formatTime = useFormatTime();
  const { palette, personColors, tabularNums } = useTheme();
  const { border, bg } = statusColors(palette, status);
  const personColor = personColors[colorIndex % 3];

  // Una sola persona: sus servicios juntos y su nombre. Varias: qué hace cada una.
  const workerNames = [...new Set(lines.map((line) => line.workerName))];
  const [onlyWorker] = workerNames.length === 1 ? workerNames : [];
  const rows =
    workerNames.length > 1
      ? lines.map((line) => `${line.serviceName} · ${line.workerName ?? 'Sin asignar'}`)
      : [onlyWorker, shared ? 'Turno compartido' : undefined].filter((text) => text !== undefined);

  const statusBlock = (
    <>
      <View style={[styles.statusCircle, { borderColor: border }]}>
        <Text style={styles.statusIcon}>{statusIcon(status)}</Text>
      </View>
      <AppText variant="small" align="center" numberOfLines={1}>
        {statusLabel(status)}
        {onStatusPress ? ' ▾' : ''}
      </AppText>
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
        <Text style={[styles.time, tabularNums]} numberOfLines={1}>
          {endTime ? `${formatTime(time)} – ${formatTime(endTime)}` : formatTime(time)}
        </Text>
        <AppText variant="h3" numberOfLines={2}>
          {clientName}
        </AppText>
        {clientPhone ? (
          <Text style={[styles.time, tabularNums]} numberOfLines={1}>
            {clientPhone}
          </Text>
        ) : null}
        {workerNames.length > 1 ? null : (
          <AppText tone="secondary" numberOfLines={2}>
            {lines.map((line) => line.serviceName).join(' + ')}
          </AppText>
        )}
        {rows.map((text, index) => (
          <View key={index} style={styles.workerRow}>
            <View style={[styles.personDot, { backgroundColor: personColor }]} />
            <AppText variant="small" tone="secondary" numberOfLines={1} style={styles.workerText}>
              {text}
            </AppText>
          </View>
        ))}
      </View>

      <View style={styles.separator} />

      {onStatusPress ? (
        <Pressable
          onPress={onStatusPress}
          hitSlop={8}
          style={({ pressed }) => [styles.statusBox, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Cambiar estado, actual: ${statusLabel(status)}`}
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
    ...t.typeScale.small,
    color: t.palette.textSecondary,
  },
  workerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.xs,
    marginTop: 2,
  },
  workerText: { flexShrink: 1 },
  personDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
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
}));

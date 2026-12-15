import type { AppointmentStatus } from '@turnos/core';

import type { ResolvedTheme } from '../theme';

type Palette = ResolvedTheme['palette'];
type PaletteKey = keyof Palette;

/**
 * Única fuente de verdad de la presentación de los estados de turno (F7 de la revisión
 * integral): etiqueta visible, glifo y tokens de color, indexados por el valor de dominio
 * de `@turnos/core`. La tarjeta de agenda, el selector de estado, el chip y el banner del
 * detalle leen de aquí; antes cada uno tenía su propia copia con claves distintas.
 *
 * Glifos (design.md §2.4): el estado nunca se comunica solo por color. ○ y ● se distinguen
 * por el relleno; ✓ queda para el turno terminado.
 */
const STATUS_META: Record<
  AppointmentStatus,
  { label: string; icon: string; border: PaletteKey; bg: PaletteKey }
> = {
  // 'created' usa el token confirmed: con el de 'in_progress' ambos estados se confundían.
  created: { label: 'Creado', icon: '○', border: 'statusConfirmedBorder', bg: 'statusConfirmedBg' },
  pending: { label: 'Pendiente', icon: '⏱', border: 'statusPendingBorder', bg: 'statusPendingBg' },
  in_progress: { label: 'En curso', icon: '●', border: 'statusActiveBorder', bg: 'statusActiveBg' },
  done: { label: 'Finalizado', icon: '✓', border: 'statusDoneBorder', bg: 'statusDoneBg' },
  no_show: { label: 'Ausente', icon: '⊘', border: 'statusNoshowBorder', bg: 'statusNoshowBg' },
  cancelled: { label: 'Cancelado', icon: '✕', border: 'statusCancelledBorder', bg: 'statusCancelledBg' },
};

/** Orden de presentación de los estados (el selector separa Cancelado al final). */
export const APPOINTMENT_STATUS_ORDER: readonly AppointmentStatus[] = [
  'created',
  'pending',
  'in_progress',
  'done',
  'no_show',
  'cancelled',
];

/** Normaliza el valor crudo de la base local; un valor desconocido se muestra como Creado. */
export function toAppointmentStatus(value: string | null | undefined): AppointmentStatus {
  return value && value in STATUS_META ? (value as AppointmentStatus) : 'created';
}

export function statusLabel(status: AppointmentStatus): string {
  return STATUS_META[status].label;
}

export function statusIcon(status: AppointmentStatus): string {
  return STATUS_META[status].icon;
}

/** Colores del estado en la paleta activa (el tema se conmuta en caliente: pasar la actual). */
export function statusColors(palette: Palette, status: AppointmentStatus): { border: string; bg: string } {
  const meta = STATUS_META[status];
  return { border: palette[meta.border], bg: palette[meta.bg] };
}

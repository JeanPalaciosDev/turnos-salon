import type { Appointment, AppointmentStatus } from './types';

const MINUTES_PER_DAY = 24 * 60;

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function timeOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * Verifica que dos turnos no se solapen para el mismo trabajador.
 * Retorna true si hay conflicto (overlap).
 */
export function hasTimeOverlap(
  existing: Pick<Appointment, 'start_time' | 'end_time'>,
  incoming: Pick<Appointment, 'start_time' | 'end_time'>
): boolean {
  const existingStart = minutesOf(existing.start_time);
  const existingEnd = minutesOf(existing.end_time);
  const incomingStart = minutesOf(incoming.start_time);
  const incomingEnd = minutesOf(incoming.end_time);

  // Overlap: incomingStart < existingEnd AND incomingEnd > existingStart
  return incomingStart < existingEnd && incomingEnd > existingStart;
}

/**
 * Estados que NO ocupan el horario del trabajador: Cancelado, Finalizado y Ausente
 * (decisión 2026-12-15, F6). Debe coincidir con la restricción GiST
 * appointments_no_overlapping_active_slots y con assert_appointment_slot_available /
 * validate_appointment_slot (migración 00027).
 */
export const SLOT_FREEING_STATUSES: readonly AppointmentStatus[] = ['cancelled', 'done', 'no_show'];

/** True si un turno en este estado ocupa su horario (Creado, Pendiente, En curso). */
export function occupiesSlot(status: AppointmentStatus): boolean {
  return !SLOT_FREEING_STATUSES.includes(status);
}

/**
 * Valida que no haya solapamiento del nuevo turno con los existentes del mismo worker.
 * Retorna lista de appointments que generan conflicto.
 */
export function validateNoOverlap(
  workerAppointments: Pick<Appointment, 'id' | 'start_time' | 'end_time' | 'status'>[],
  incoming: Pick<Appointment, 'start_time' | 'end_time'>,
  excludeId?: string
): Pick<Appointment, 'id' | 'start_time' | 'end_time' | 'status'>[] {
  return workerAppointments.filter(
    (appt) =>
      appt.id !== excludeId &&
      occupiesSlot(appt.status) &&
      hasTimeOverlap(appt, incoming)
  );
}

/**
 * Primer inicio libre a partir del pedido, con la misma duración y en el mismo día, para
 * sugerirlo cuando el horario elegido se solapa. Salta al final de los turnos que chocan
 * hasta encontrar un hueco. undefined si el turno ya no cabe antes de la medianoche.
 */
export function findNextFreeStart(
  workerAppointments: Pick<Appointment, 'id' | 'start_time' | 'end_time' | 'status'>[],
  incoming: Pick<Appointment, 'start_time' | 'end_time'>,
  excludeId?: string
): string | undefined {
  const duration = minutesOf(incoming.end_time) - minutesOf(incoming.start_time);
  if (duration <= 0) return undefined;
  let start = minutesOf(incoming.start_time);
  while (start + duration <= MINUTES_PER_DAY) {
    const candidate = { start_time: timeOf(start), end_time: timeOf(start + duration) };
    const conflicts = validateNoOverlap(workerAppointments, candidate, excludeId);
    if (conflicts.length === 0) return candidate.start_time;
    start = Math.max(...conflicts.map((c) => minutesOf(c.end_time)));
  }
  return undefined;
}

/**
 * Valida campos requeridos de un servicio.
 */
export function validateService(data: {
  name?: string;
  duration_minutes?: number;
  default_price_amount?: number;
}): string[] {
  const errors: string[] = [];

  if (!data.name || data.name.trim().length === 0) {
    errors.push('El nombre del servicio es requerido');
  }
  if (data.duration_minutes == null || data.duration_minutes <= 0) {
    errors.push('La duración debe ser mayor a 0 minutos');
  }
  if (data.default_price_amount == null || data.default_price_amount <= 0) {
    errors.push('El precio debe ser mayor a 0');
  }

  return errors;
}

/**
 * Valida campos requeridos de un cliente.
 */
export function validateClient(data: {
  name?: string;
}): string[] {
  const errors: string[] = [];

  if (!data.name || data.name.trim().length === 0) {
    errors.push('El nombre del cliente es requerido');
  }

  return errors;
}

/**
 * Valida campos requeridos de un trabajador.
 */
export function validateWorker(data: {
  name?: string;
  commission_type?: string;
  commission_value?: number;
}): string[] {
  const errors: string[] = [];

  if (!data.name || data.name.trim().length === 0) {
    errors.push('El nombre del trabajador es requerido');
  }
  if (!data.commission_type || !['percentage', 'fixed_per_service'].includes(data.commission_type)) {
    errors.push('El tipo de comisión debe ser "percentage" o "fixed_per_service"');
  }
  if (data.commission_value == null || data.commission_value < 0) {
    errors.push('El valor de comisión debe ser 0 o mayor');
  }
  if (data.commission_type === 'percentage' && data.commission_value != null && data.commission_value > 100) {
    errors.push('El porcentaje de comisión no puede superar 100');
  }

  return errors;
}

export const BUSINESS_NAME_MAX_LENGTH = 100;

/**
 * Valida los ajustes editables del negocio: nombre, moneda base (ISO 4217 de
 * 3 letras mayúsculas) y zona horaria (identificador IANA no vacío).
 */
export function validateBusinessSettings(data: {
  name?: string;
  base_currency?: string;
  timezone?: string;
}): string[] {
  const errors: string[] = [];

  const name = data.name?.trim() ?? '';
  if (name.length === 0) {
    errors.push('El nombre del salón es requerido');
  } else if (name.length > BUSINESS_NAME_MAX_LENGTH) {
    errors.push(`El nombre del salón no puede superar ${BUSINESS_NAME_MAX_LENGTH} caracteres`);
  }

  if (!data.base_currency || !/^[A-Z]{3}$/.test(data.base_currency)) {
    errors.push('La moneda base debe ser un código de 3 letras');
  }

  if (!data.timezone || data.timezone.trim().length === 0) {
    errors.push('La zona horaria es requerida');
  }

  return errors;
}

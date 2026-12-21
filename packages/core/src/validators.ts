import type { AppointmentStatus } from './types';

// Sin control de solapamiento desde 00034 (decisión de Jean, 2026-12-21): un trabajador
// atiende varias clientas a la vez intercalándolas, así que los turnos pueden cruzarse.

/**
 * Estados de un turno ya resuelto: Cancelado, Finalizado y Ausente (decisión 2026-12-15, F6).
 * Solo distingue los turnos todavía por atender (p. ej. para ofrecer el recordatorio).
 */
export const SLOT_FREEING_STATUSES: readonly AppointmentStatus[] = ['cancelled', 'done', 'no_show'];

/** True si el turno sigue por atender (Creado, Pendiente, En curso). */
export function occupiesSlot(status: AppointmentStatus): boolean {
  return !SLOT_FREEING_STATUSES.includes(status);
}

/**
 * Duración de un servicio "sin duración fija" (00033): depende del cliente. Un turno con al
 * menos uno de estos servicios no tiene fin determinado: se guarda con fin = inicio.
 */
export const FLEXIBLE_DURATION_MINUTES = 0;

/** true si el servicio no tiene duración fija. */
export function isFlexibleDuration(durationMinutes: number): boolean {
  return durationMinutes === FLEXIBLE_DURATION_MINUTES;
}

/** Precio de un servicio "a definir" (00033): se fija al cobrar. */
export const UNSET_PRICE_AMOUNT = 0;

/**
 * Valida campos requeridos de un servicio. La duración 0 es "sin duración fija" y el precio 0
 * es "a definir" (00033); los negativos siguen prohibidos.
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
  if (data.duration_minutes == null || data.duration_minutes < 0) {
    errors.push('La duración no puede ser negativa');
  }
  if (data.default_price_amount == null || data.default_price_amount < 0) {
    errors.push('El precio no puede ser negativo');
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

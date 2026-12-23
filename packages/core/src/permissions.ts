import { FINAL_STATUSES } from './dayClosing';
import type { UserProfile, Appointment, AppointmentStatus } from './types';

/**
 * El owner tiene acceso total.
 * El worker solo ve su propia agenda y puede marcar completado.
 */

export function canViewAppointment(user: UserProfile, appointment: Appointment): boolean {
  if (user.role === 'owner') return true;
  // Worker solo ve sus propios turnos
  return user.worker_id === appointment.worker_id;
}

export function canCreateAppointment(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canEditAppointment(user: UserProfile, _appointment: Appointment): boolean {
  return user.role === 'owner';
}

export function canCancelAppointment(user: UserProfile, _appointment: Appointment): boolean {
  return user.role === 'owner';
}

export function canCompleteAppointment(user: UserProfile, appointment: Appointment): boolean {
  if (user.role === 'owner') return true;
  // Worker puede marcar completado solo sus propios turnos
  return user.worker_id === appointment.worker_id;
}

/**
 * Estados que un trabajador puede poner en un turno suyo. Nunca Cancelado. En un turno compartido
 * (00035) tampoco lo finaliza ni lo reabre: cerraría el turno de los demás; eso es del dueño. El
 * servidor aplica la misma regla en set_own_appointment_status.
 */
export function canWorkerSetStatus(
  appointment: { status: AppointmentStatus; isShared: boolean },
  next: AppointmentStatus
): boolean {
  if (appointment.status === 'cancelled' || next === 'cancelled') return false;
  if (!appointment.isShared) return true;
  return !FINAL_STATUSES.includes(appointment.status) && !FINAL_STATUSES.includes(next);
}

export function canManageServices(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canManageWorkers(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canManageClients(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canViewPayments(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canRecordPayment(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canViewCommissions(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canViewDashboard(user: UserProfile): boolean {
  return user.role === 'owner';
}

export function canManageBusinessSettings(user: UserProfile): boolean {
  return user.role === 'owner';
}

/** Cierre del día: cerrar, editar y ver el resumen (spec cierre-del-dia). Solo el dueño. */
export function canManageDayClosings(user: UserProfile): boolean {
  return user.role === 'owner';
}

/** "Mis días": el trabajador ve sus propias líneas de los días cerrados (fase 2 del cierre). */
export function canViewOwnDayClosings(user: UserProfile): boolean {
  return user.role === 'worker' && Boolean(user.worker_id);
}

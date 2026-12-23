import { Q } from '@nozbe/watermelondb';
import {
  type Appointment,
  type AppointmentStatus,
  canCancelAppointment,
  canCreateAppointment,
  canEditAppointment,
  canWorkerSetStatus,
  isFlexibleDuration,
  type UserProfile,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { generateUuidV7 } from '../auth/uuid';
import { database, type AppointmentModel, type ServiceModel } from '../database';
import { getSupabaseClient } from '../lib/supabase';
import {
  type AppointmentLineDraft,
  getAppointmentServices,
  prepareAppointmentLines,
} from './appointmentServiceRepository';
import { getPaidLineIds } from './paymentRepository';
import { ValidationError } from '../lib/errors';

/**
 * Borrador de turno: uno o más servicios, cada uno con su trabajador y su precio (decisión de Jean,
 * 2026-12-23). La hora de fin se deriva de la suma de duraciones de los servicios.
 */
export type AppointmentFullDraft = {
  date: string; // "YYYY-MM-DD"
  startTime: string; // "HH:mm"
  /** Servicios en orden. El trabajador del primero queda como principal del turno. */
  lines: AppointmentLineDraft[];
  clientId: string;
  notes?: string;
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class AppointmentValidationError extends ValidationError {
  constructor(messages: string[]) {
    super(messages);
    this.name = 'AppointmentValidationError';
  }
}

// Sin control de solapamiento desde 00034 (decisión de Jean, 2026-12-21): un trabajador
// atiende varias clientas a la vez intercalándolas, así que sus turnos pueden cruzarse.

function getAppointmentsCollection() {
  return database.get<AppointmentModel>(TABLES.APPOINTMENTS);
}

function getServicesCollection() {
  return database.get<ServiceModel>(TABLES.SERVICES);
}

function assertCanCreate(profile: UserProfile): void {
  if (!canCreateAppointment(profile)) {
    throw new Error('Solo la cuenta owner puede crear turnos.');
  }
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Deriva la hora de fin sumando la duración del servicio a la de inicio.
 * Rechaza si cruza medianoche (el modelo no soporta turnos que cambian de día).
 */
function deriveEndTime(startTime: string, durationMinutes: number): string {
  const end = toMinutes(startTime) + durationMinutes;

  if (end >= 24 * 60) {
    throw new AppointmentValidationError([
      'El turno no puede terminar después de la medianoche. Elige una hora más temprana.',
    ]);
  }

  return minutesToTime(end);
}

/**
 * Hora de fin a partir de la suma de duraciones de los servicios del turno (30 minutos si no
 * suman nada, p. ej. servicios borrados). Rechaza si cruza medianoche. Un servicio que se
 * reparten dos personas cuenta una sola vez: lo hacen juntas.
 * Si al menos un servicio no tiene duración fija (00033), todo el turno queda sin hora de fin:
 * fin = inicio (decisión de Jean, 2026-12-21).
 */
function deriveEndTimeForServices(
  catalog: Map<string, ServiceModel>,
  serviceIds: string[],
  startTime: string
): string {
  const selected = [...new Set(serviceIds)].flatMap((id) => catalog.get(id) ?? []);
  if (selected.some((s) => isFlexibleDuration(s.durationMinutes))) {
    return startTime;
  }
  const totalDuration = selected.reduce((sum, s) => sum + s.durationMinutes, 0);
  return deriveEndTime(startTime, totalDuration || 30);
}

async function fetchCatalog(profile: UserProfile): Promise<Map<string, ServiceModel>> {
  const services = await getServicesCollection()
    .query(Q.where('business_id', profile.business_id), Q.where('is_deleted', false))
    .fetch();
  return new Map(services.map((s) => [s.id, s]));
}

function lineErrors(lines: AppointmentLineDraft[]): string[] {
  if (lines.length === 0) return ['Elige al menos un servicio.'];
  const errors: string[] = [];
  if (lines.some((line) => !line.workerId)) {
    errors.push(
      lines.length === 1 ? 'Elige un trabajador.' : 'Elige un trabajador para cada servicio.'
    );
  }
  const assigned = lines.filter((line) => line.workerId);
  if (new Set(assigned.map((line) => `${line.serviceId} ${line.workerId}`)).size < assigned.length) {
    errors.push('Un servicio compartido necesita trabajadores distintos.');
  }
  if (
    lines.some(
      ({ priceAmount }) =>
        priceAmount !== undefined && (!Number.isInteger(priceAmount) || priceAmount < 0)
    )
  ) {
    errors.push('Revisa los precios: deben ser un número mayor o igual a 0.');
  }
  return errors;
}

/** Valida el borrador y resuelve lo que comparten el alta y la edición. */
async function prepareDraft(profile: UserProfile, draft: AppointmentFullDraft) {
  const date = draft.date.trim();
  const startTime = draft.startTime.trim();
  const errors: string[] = [];
  if (!DATE_PATTERN.test(date)) errors.push('La fecha debe tener el formato AAAA-MM-DD.');
  if (!TIME_PATTERN.test(startTime)) {
    errors.push('La hora de inicio debe tener el formato HH:mm.');
  }
  if (!draft.clientId) errors.push('Elige un cliente.');
  errors.push(...lineErrors(draft.lines));
  const main = draft.lines[0];
  if (errors.length > 0 || !main) throw new AppointmentValidationError(errors);

  const catalog = await fetchCatalog(profile);
  const serviceIds = draft.lines.map((line) => line.serviceId);
  return {
    catalog,
    fields: {
      date,
      startTime,
      endTime: deriveEndTimeForServices(catalog, serviceIds, startTime),
      // Trabajador principal y servicio del turno: los del primer servicio (00035).
      workerId: main.workerId,
      serviceId: main.serviceId,
      clientId: draft.clientId,
      notes: draft.notes?.trim() || undefined,
    },
  };
}

function assertAppointmentBelongsToProfile(
  appointment: AppointmentModel,
  profile: UserProfile
): void {
  if (appointment.businessId !== profile.business_id || appointment.isDeleted) {
    throw new Error('El turno no existe o no pertenece al negocio actual.');
  }
}

/**
 * Observa los turnos activos del negocio para una fecha, ordenados por hora de
 * inicio. Un worker solo ve los suyos (el pull remoto ya filtra, y acá se refuerza).
 */
export function observeAppointmentsForDay(profile: UserProfile, date: string) {
  const clauses = [
    Q.where('business_id', profile.business_id),
    Q.where('date', date),
    Q.where('is_deleted', false),
    Q.sortBy('start_time', Q.asc),
  ];

  if (profile.role === 'worker' && profile.worker_id) {
    clauses.splice(2, 0, Q.where('worker_id', profile.worker_id));
  }

  return getAppointmentsCollection().query(...clauses).observe();
}

/**
 * Observa los turnos pendientes de atender (creados, pendientes o en curso) desde
 * una fecha en adelante, ordenados cronológicamente. Un worker solo ve los suyos.
 */
export function observeUpcomingAppointments(profile: UserProfile, fromDate: string) {
  const clauses = [
    Q.where('business_id', profile.business_id),
    Q.where('date', Q.gte(fromDate)),
    Q.where('is_deleted', false),
    Q.where('status', Q.oneOf(['created', 'pending', 'in_progress'])),
    Q.sortBy('date', Q.asc),
    Q.sortBy('start_time', Q.asc),
  ];

  if (profile.role === 'worker' && profile.worker_id) {
    clauses.splice(3, 0, Q.where('worker_id', profile.worker_id));
  }

  return getAppointmentsCollection().query(...clauses).observe();
}

export async function getAppointment(
  profile: UserProfile,
  appointmentId: string
): Promise<AppointmentModel> {
  const appointment = await getAppointmentsCollection().find(appointmentId);
  assertAppointmentBelongsToProfile(appointment, profile);

  if (profile.role === 'worker' && appointment.workerId !== profile.worker_id) {
    throw new Error('El turno no existe o no pertenece al negocio actual.');
  }

  return appointment;
}

/**
 * Cancelar es una transición de estado (status='cancelled'), NO un soft delete.
 * Conserva el turno visible (tachado) en la agenda.
 */
export async function cancelAppointment(
  profile: UserProfile,
  appointmentId: string
): Promise<AppointmentModel> {
  const appointment = await getAppointment(profile, appointmentId);

  if (!canCancelAppointment(profile, toAppointment(appointment))) {
    throw new Error('Solo la cuenta owner puede cancelar turnos.');
  }

  return database.write(async () =>
    appointment.update((record) => {
      assertAppointmentBelongsToProfile(record, profile);
      record.status = 'cancelled';
      record.updatedAt = Date.now();
    })
  );
}

/**
 * Crea un turno con sus servicios, cada uno con su trabajador y su precio, en una sola escritura.
 * Deriva end_time de la suma de duraciones. Solo owner.
 */
export async function createAppointmentWithServices(
  profile: UserProfile,
  draft: AppointmentFullDraft
): Promise<AppointmentModel> {
  assertCanCreate(profile);
  const { catalog, fields } = await prepareDraft(profile, draft);
  const id = generateUuidV7();

  return database.write(async () => {
    const appointment = getAppointmentsCollection().prepareCreate((record) => {
      record._raw.id = id;
      record.businessId = profile.business_id;
      Object.assign(record, fields);
      record.status = 'created';
      record.isDeleted = false;
      record.updatedAt = Date.now();
      record.syncVersion = 0;
    });
    const main = { id, workerId: fields.workerId };
    await database.batch(
      appointment,
      ...prepareAppointmentLines(profile, main, [], draft.lines, catalog)
    );
    return appointment;
  });
}

/**
 * Actualiza un turno y sus servicios (owner) en una sola escritura. No deja quitar un servicio que
 * tiene cobros: ese dinero quedaría sin saber a quién suma. Cambiar quién lo hizo sí se puede, y
 * sus cobros pasan a sumar a esa persona.
 */
export async function updateAppointmentWithServices(
  profile: UserProfile,
  appointmentId: string,
  draft: AppointmentFullDraft
): Promise<AppointmentModel> {
  const appointment = await getAppointment(profile, appointmentId);
  if (!canEditAppointment(profile, toAppointment(appointment))) {
    throw new Error('Solo la cuenta owner puede editar turnos.');
  }
  const { catalog, fields } = await prepareDraft(profile, draft);
  const existing = await getAppointmentServices(profile, appointmentId);
  const paid = await getPaidLineIds(profile, appointmentId);
  const kept = new Set(draft.lines.map((line) => line.id));
  if (existing.some((row) => paid.has(row.id) && !kept.has(row.id))) {
    throw new AppointmentValidationError([
      'No puedes quitar un servicio con cobros. Anula primero esos cobros.',
    ]);
  }

  await database.write(async () => {
    assertAppointmentBelongsToProfile(appointment, profile);
    const main = { id: appointmentId, workerId: fields.workerId };
    await database.batch(
      appointment.prepareUpdate((record) => {
        Object.assign(record, fields);
        record.updatedAt = Date.now();
      }),
      ...prepareAppointmentLines(profile, main, existing, draft.lines, catalog)
    );
  });
  return appointment;
}

/**
 * Cambia el estado de un turno propio del trabajador por la RPC `set_own_appointment_status`
 * (online). Cancelar queda solo para el dueño.
 */
export async function setOwnAppointmentStatus(
  profile: UserProfile,
  appointmentId: string,
  status: AppointmentStatus
): Promise<void> {
  // getAppointment valida business_id y que el turno sea del trabajador.
  const appointment = await getAppointment(profile, appointmentId);
  if (profile.role !== 'worker') throw new Error('Solo un trabajador usa esta acción.');
  if (status === 'cancelled') throw new Error('Solo el dueño puede cancelar turnos.');
  if (appointment.status === 'cancelled') throw new Error('El turno está cancelado.');
  if (!canWorkerSetStatus(appointment, status)) {
    throw new Error('Este turno es compartido: solo el dueño puede finalizarlo o reabrirlo.');
  }

  const { error } = await getSupabaseClient().rpc('set_own_appointment_status', {
    p_appointment_id: appointmentId,
    p_status: status,
  });
  if (error) {
    const isNetwork =
      !error.code && /fetch|network|failed to fetch|timeout/i.test(error.message ?? '');
    if (isNetwork) throw new Error('Necesitas conexión para cambiar el estado del turno.');
    throw new Error(`No se pudo cambiar el estado: ${error.message}`);
  }
  // Sin escritura local: el pull posterior (syncNow en el llamador) trae el estado del servidor.
}

/** Cambia el estado de un turno (owner). Para el chip-group de la pantalla editar. */
export async function setAppointmentStatus(
  profile: UserProfile,
  appointmentId: string,
  status: AppointmentStatus
): Promise<AppointmentModel> {
  const appointment = await getAppointment(profile, appointmentId);
  if (!canEditAppointment(profile, toAppointment(appointment))) {
    throw new Error('Solo la cuenta owner puede editar turnos.');
  }
  return database.write(async () =>
    appointment.update((record) => {
      assertAppointmentBelongsToProfile(record, profile);
      record.status = status;
      record.updatedAt = Date.now();
    })
  );
}

/** Adapta un modelo local al tipo de dominio de @turnos/core (para permisos). */
function toAppointment(record: AppointmentModel): Appointment {
  return {
    id: record.id,
    business_id: record.businessId,
    date: record.date,
    start_time: record.startTime,
    end_time: record.endTime,
    status: record.status,
    service_id: record.serviceId,
    worker_id: record.workerId,
    client_id: record.clientId,
    notes: record.notes,
    updated_at: record.updatedAt,
    sync_version: record.syncVersion,
    is_deleted: record.isDeleted,
  };
}

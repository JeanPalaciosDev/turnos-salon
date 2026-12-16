import { Q } from '@nozbe/watermelondb';
import {
  type Appointment,
  type AppointmentStatus,
  canCancelAppointment,
  canCreateAppointment,
  canEditAppointment,
  type UserProfile,
  occupiesSlot,
  findNextFreeStart,
  validateNoOverlap,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { generateUuidV7 } from '../auth/uuid';
import { database, type AppointmentModel, type ServiceModel } from '../database';
import { getSupabaseClient } from '../lib/supabase';
import { setAppointmentServices } from './appointmentServiceRepository';
import { ValidationError } from '../lib/errors';

/**
 * Borrador de turno del rediseño: varios servicios y trabajador OPCIONAL
 * ("Sin asignar"). La hora de fin se deriva de la suma de duraciones de los
 * servicios elegidos.
 */
export type AppointmentFullDraft = {
  date: string; // "YYYY-MM-DD"
  startTime: string; // "HH:mm"
  serviceIds: string[];
  workerId?: string; // undefined = sin asignar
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

/**
 * Se lanza cuando el turno se solapa con otro del mismo worker. Se detecta
 * localmente antes de escribir; el servidor revalida vía exclusión GiST al push.
 */
export class AppointmentOverlapError extends Error {
  constructor(
    readonly conflicts: Pick<Appointment, 'id' | 'start_time' | 'end_time'>[],
    /** Primer inicio libre del mismo día con la misma duración (findNextFreeStart). */
    readonly suggestedStart?: string
  ) {
    super('El horario se superpone con otra cita del mismo profesional.');
    this.name = 'AppointmentOverlapError';
  }
}

/** Mensaje al reabrir un turno cuyo horario ya ocupa otro (F6: Finalizado y Ausente lo liberan). */
export const REOPEN_OVERLAP_MESSAGE =
  'Ese horario ya lo ocupa otro turno del mismo profesional. Cambia la hora del turno antes de reabrirlo.';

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
 * suman nada, p. ej. servicios borrados). Rechaza si cruza medianoche.
 */
async function deriveEndTimeForServices(
  profile: UserProfile,
  serviceIds: string[],
  startTime: string
): Promise<string> {
  const services = await getServicesCollection()
    .query(Q.where('business_id', profile.business_id), Q.where('is_deleted', false))
    .fetch();
  const byId = new Map(services.map((s) => [s.id, s]));
  const totalDuration = serviceIds.reduce(
    (sum, id) => sum + (byId.get(id)?.durationMinutes ?? 0),
    0
  );
  return deriveEndTime(startTime, totalDuration || 30);
}

type NormalizedDraft = {
  date: string;
  startTime: string;
  endTime: string;
  serviceId: string;
  workerId: string;
  clientId: string;
  notes?: string;
};

function toOverlapShape(
  record: AppointmentModel
): Pick<Appointment, 'id' | 'start_time' | 'end_time' | 'status'> {
  return {
    id: record.id,
    start_time: record.startTime,
    end_time: record.endTime,
    status: record.status,
  };
}

/**
 * Validación local de solapamiento (R8.1) con los turnos del mismo worker en la
 * misma fecha. Ignora cancelados y el propio turno al editar (excludeId). El
 * servidor revalida transaccionalmente al push; esta comprobación es UX temprana.
 */
async function assertNoLocalOverlap(
  profile: UserProfile,
  normalized: NormalizedDraft,
  excludeId?: string
): Promise<void> {
  const sameWorkerSameDay = await getAppointmentsCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('worker_id', normalized.workerId),
      Q.where('date', normalized.date),
      Q.where('is_deleted', false)
    )
    .fetch();

  const existing = sameWorkerSameDay.map(toOverlapShape);
  const incoming = { start_time: normalized.startTime, end_time: normalized.endTime };
  const conflicts = validateNoOverlap(existing, incoming, excludeId);

  if (conflicts.length > 0) {
    throw new AppointmentOverlapError(
      conflicts.map((conflict) => ({
        id: conflict.id,
        start_time: conflict.start_time,
        end_time: conflict.end_time,
      })),
      findNextFreeStart(existing, incoming, excludeId)
    );
  }
}

/**
 * Al pasar un turno de un estado que libera el horario (Finalizado, Ausente, Cancelado) a uno
 * que lo ocupa, el hueco pudo haberse usado para otro turno (F6). Se revisa en local antes de
 * escribir; el servidor lo revalida con la restricción GiST.
 */
async function assertCanReopen(
  profile: UserProfile,
  appointment: AppointmentModel,
  nextStatus: AppointmentStatus
): Promise<void> {
  if (!appointment.workerId || occupiesSlot(appointment.status) || !occupiesSlot(nextStatus)) {
    return;
  }
  try {
    await assertNoLocalOverlap(
      profile,
      {
        date: appointment.date,
        startTime: appointment.startTime,
        endTime: appointment.endTime,
        serviceId: appointment.serviceId ?? '',
        workerId: appointment.workerId,
        clientId: appointment.clientId,
      },
      appointment.id
    );
  } catch (error) {
    if (error instanceof AppointmentOverlapError) throw new Error(REOPEN_OVERLAP_MESSAGE);
    throw error;
  }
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
 * Conserva el turno visible (tachado) en la agenda y libera el slot en la
 * exclusión GiST del servidor (el índice ignora status='cancelled').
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
 * Crea un turno del modelo del rediseño: varios servicios (tabla puente) y
 * trabajador opcional. Deriva end_time de la suma de duraciones. Solo owner.
 * El anti-solapamiento local solo aplica cuando hay trabajador asignado (un
 * turno "Sin asignar" no compite por la agenda de nadie, igual que el GiST).
 */
export async function createAppointmentWithServices(
  profile: UserProfile,
  draft: AppointmentFullDraft
): Promise<AppointmentModel> {
  assertCanCreate(profile);

  const date = draft.date.trim();
  const startTime = draft.startTime.trim();
  const errors: string[] = [];
  if (!DATE_PATTERN.test(date)) errors.push('La fecha debe tener el formato AAAA-MM-DD.');
  if (!TIME_PATTERN.test(startTime))
    {errors.push('La hora de inicio debe tener el formato HH:mm.');}
  if (!draft.clientId) errors.push('Elige un cliente.');
  if (draft.serviceIds.length === 0) errors.push('Elige al menos un servicio.');
  if (errors.length > 0) throw new AppointmentValidationError([...new Set(errors)]);

  // Sumar duraciones de los servicios elegidos.
  const endTime = await deriveEndTimeForServices(profile, draft.serviceIds, startTime);

  if (draft.workerId) {
    await assertNoLocalOverlap(
      profile,
      {
        date,
        startTime,
        endTime,
        serviceId: draft.serviceIds[0],
        workerId: draft.workerId,
        clientId: draft.clientId,
      },
      undefined
    );
  }

  const id = generateUuidV7();
  const notes = draft.notes?.trim() || undefined;

  const appointment = await database.write(async () =>
    getAppointmentsCollection().create((record) => {
      record._raw.id = id;
      record.businessId = profile.business_id;
      record.date = date;
      record.startTime = startTime;
      record.endTime = endTime;
      record.status = 'created';
      record.serviceId = draft.serviceIds[0]; // compat legacy
      record.workerId = draft.workerId;
      record.clientId = draft.clientId;
      record.notes = notes;
      record.isDeleted = false;
      record.updatedAt = Date.now();
      record.syncVersion = 0;
    })
  );

  await setAppointmentServices(profile, id, draft.serviceIds);
  return appointment;
}

/** Actualiza un turno multi-servicio (owner). Reemplaza el set de servicios. */
export async function updateAppointmentWithServices(
  profile: UserProfile,
  appointmentId: string,
  draft: AppointmentFullDraft
): Promise<AppointmentModel> {
  const appointment = await getAppointment(profile, appointmentId);
  if (!canEditAppointment(profile, toAppointment(appointment))) {
    throw new Error('Solo la cuenta owner puede editar turnos.');
  }

  const date = draft.date.trim();
  const startTime = draft.startTime.trim();
  const endTime = await deriveEndTimeForServices(profile, draft.serviceIds, startTime);

  // Un turno Finalizado, Ausente o Cancelado no ocupa horario (F6): editarlo no compite.
  if (draft.workerId && occupiesSlot(appointment.status)) {
    await assertNoLocalOverlap(
      profile,
      {
        date,
        startTime,
        endTime,
        serviceId: draft.serviceIds[0] ?? '',
        workerId: draft.workerId,
        clientId: draft.clientId,
      },
      appointmentId
    );
  }

  await database.write(async () =>
    appointment.update((record) => {
      assertAppointmentBelongsToProfile(record, profile);
      record.date = date;
      record.startTime = startTime;
      record.endTime = endTime;
      record.serviceId = draft.serviceIds[0];
      record.workerId = draft.workerId;
      record.clientId = draft.clientId;
      record.notes = draft.notes?.trim() || undefined;
      record.updatedAt = Date.now();
    })
  );

  await setAppointmentServices(profile, appointmentId, draft.serviceIds);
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
  await assertCanReopen(profile, appointment, status);

  const { error } = await getSupabaseClient().rpc('set_own_appointment_status', {
    p_appointment_id: appointmentId,
    p_status: status,
  });
  if (error) {
    const isNetwork =
      !error.code && /fetch|network|failed to fetch|timeout/i.test(error.message ?? '');
    if (isNetwork) throw new Error('Necesitas conexión para cambiar el estado del turno.');
    // 23P01: la restricción GiST rechazó reabrir un turno sobre un horario ya ocupado (F6).
    if (error.code === '23P01') throw new Error(REOPEN_OVERLAP_MESSAGE);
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
  await assertCanReopen(profile, appointment, status);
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

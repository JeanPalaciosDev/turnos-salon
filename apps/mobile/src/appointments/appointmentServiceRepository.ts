import { Q } from '@nozbe/watermelondb';
import type { UserProfile } from '@turnos/core';
import { TABLES } from '@turnos/models';

import { generateUuidV7 } from '../auth/uuid';
import { database, type AppointmentServiceModel, type ServiceModel } from '../database';

/** Un servicio del turno: qué se hace, quién lo hace y a qué precio. */
export type AppointmentLineDraft = {
  /** Fila existente que se conserva; sin id es un servicio nuevo. */
  id?: string;
  serviceId: string;
  workerId: string;
  /** Precio en este turno (entero). Sin valor: el del catálogo, o el que ya tenía la fila. */
  priceAmount?: number;
  priceCurrency?: string;
};

function getBridgeCollection() {
  return database.get<AppointmentServiceModel>(TABLES.APPOINTMENT_SERVICES);
}

/** Orden en que se agregaron: los ids son UUID v7 y crecen con el tiempo. */
function inOrder(rows: AppointmentServiceModel[]): AppointmentServiceModel[] {
  return [...rows].sort((a, b) => a.id.localeCompare(b.id));
}

function queryLines(profile: UserProfile, appointmentIds: string[]) {
  return getBridgeCollection().query(
    Q.where('business_id', profile.business_id),
    Q.where('appointment_id', Q.oneOf(appointmentIds)),
    Q.where('is_deleted', false)
  );
}

/** Servicios activos de un turno, en el orden en que se agregaron. */
export async function getAppointmentServices(
  profile: UserProfile,
  appointmentId: string
): Promise<AppointmentServiceModel[]> {
  return inOrder(await queryLines(profile, [appointmentId]).fetch());
}

/** Observa los servicios activos de varios turnos (la agenda de un día), también si cambian. */
export function observeAppointmentServices(profile: UserProfile, appointmentIds: string[]) {
  return queryLines(profile, appointmentIds).observeWithColumns([
    'service_id',
    'worker_id',
    'price_amount',
    'price_currency',
  ]);
}

/** Agrupa por turno, cada uno en orden. */
export function linesByAppointment(
  rows: AppointmentServiceModel[]
): Map<string, AppointmentServiceModel[]> {
  const map = new Map<string, AppointmentServiceModel[]>();
  for (const row of inOrder(rows)) {
    map.set(row.appointmentId, [...(map.get(row.appointmentId) ?? []), row]);
  }
  return map;
}

/**
 * Prepara (sin escribir) los cambios para que el turno quede con exactamente estas líneas: conserva
 * las que traen id, crea las nuevas y da de baja lógica las que ya no están. Quien llama los pasa a
 * `database.batch` junto con el turno, en el mismo instante en que se preparan.
 *
 * `worker_id` se guarda solo si es distinto del trabajador principal (00035).
 */
export function prepareAppointmentLines(
  profile: UserProfile,
  appointment: { id: string; workerId: string },
  existing: AppointmentServiceModel[],
  lines: AppointmentLineDraft[],
  catalog: Map<string, ServiceModel>
): AppointmentServiceModel[] {
  const now = Date.now();
  const existingById = new Map(existing.map((row) => [row.id, row]));
  const kept = new Set(lines.map((line) => line.id));
  const ownWorker = (line: AppointmentLineDraft) =>
    line.workerId === appointment.workerId ? undefined : line.workerId;

  const removed = existing
    .filter((row) => !kept.has(row.id))
    .map((row) =>
      row.prepareUpdate((r) => {
        r.isDeleted = true;
        r.updatedAt = now;
      })
    );

  // Los ids de un mismo milisegundo no salen en orden: se ordenan para conservar el de las líneas.
  const newIds = lines.map(() => generateUuidV7()).sort();
  const saved = lines.map((line, index) => {
    const current = line.id ? existingById.get(line.id) : undefined;
    if (current) {
      return current.prepareUpdate((r) => {
        r.workerId = ownWorker(line);
        if (line.priceAmount !== undefined) r.priceAmount = line.priceAmount;
        if (line.priceCurrency) r.priceCurrency = line.priceCurrency;
        r.updatedAt = now;
      });
    }
    const service = catalog.get(line.serviceId);
    return getBridgeCollection().prepareCreate((row) => {
      row._raw.id = newIds[index];
      row.businessId = profile.business_id;
      row.appointmentId = appointment.id;
      row.serviceId = line.serviceId;
      row.workerId = ownWorker(line);
      row.durationMinutes = service?.durationMinutes;
      row.priceAmount = line.priceAmount ?? service?.defaultPriceAmount;
      row.priceCurrency = line.priceCurrency || service?.defaultPriceCurrency;
      row.isDeleted = false;
      row.updatedAt = now;
      row.syncVersion = 0;
    });
  });

  return [...removed, ...saved];
}

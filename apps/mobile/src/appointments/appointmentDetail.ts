import type { UserProfile } from '@turnos/core';

import type { AppointmentModel } from '../database';
import { getClient } from '../clients/clientRepository';
import { getService } from '../services/serviceRepository';
import { getWorker } from '../workers/workerRepository';
import { getAppointment } from './appointmentRepository';
import { getAppointmentServices } from './appointmentServiceRepository';

/** Servicio de un turno con los nombres resueltos. */
export type AppointmentLineDetail = {
  id: string;
  serviceId: string;
  serviceName: string;
  /** Quién lo hace: el suyo o, si no indica, el trabajador principal del turno. */
  workerId: string | undefined;
  workerName: string;
  priceAmount: number;
  /** Vacía si el servicio no tenía precio guardado. */
  priceCurrency: string;
};

/** Turno con los nombres resueltos de su cliente, sus servicios y quién hace cada uno. */
export type AppointmentDetail = {
  appointment: AppointmentModel;
  lines: AppointmentLineDetail[];
  clientName: string;
  /** Teléfono del cliente, si se puede leer (el trabajador no lo recibe). */
  clientPhone?: string;
};

async function workerNameOf(profile: UserProfile, workerId: string | undefined): Promise<string> {
  if (!workerId) return 'Sin asignar';
  try {
    return (await getWorker(profile, workerId)).name;
  } catch {
    return 'Trabajador no disponible';
  }
}

/**
 * Lee un turno y resuelve los nombres que muestran el detalle, la edición y los cobros. Si un
 * servicio, cliente o trabajador ya no se puede leer (borrado o fuera del alcance), usa un texto de
 * reemplazo en lugar de fallar. Los errores del propio turno (no existe, sin permiso) sí se
 * propagan.
 */
export async function loadAppointmentDetail(
  profile: UserProfile,
  appointmentId: string
): Promise<AppointmentDetail> {
  const appointment = await getAppointment(profile, appointmentId);
  const rows = await getAppointmentServices(profile, appointmentId);
  const lines = await Promise.all(
    rows.map(async (row) => {
      const workerId = row.workerId ?? appointment.workerId;
      const [serviceName, workerName] = await Promise.all([
        getService(profile, row.serviceId).then(
          (service) => service.name,
          () => 'Servicio'
        ),
        workerNameOf(profile, workerId),
      ]);
      return {
        id: row.id,
        serviceId: row.serviceId,
        serviceName,
        workerId,
        workerName,
        priceAmount: row.priceAmount ?? 0,
        priceCurrency: row.priceCurrency ?? '',
      };
    })
  );

  let clientName = appointment.clientId;
  let clientPhone: string | undefined;
  try {
    const client = await getClient(profile, appointment.clientId);
    clientName = client.name;
    clientPhone = client.phone;
  } catch {
    // Nombre no disponible: se muestra el id.
  }

  return { appointment, lines, clientName, clientPhone };
}

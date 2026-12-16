import type { UserProfile } from '@turnos/core';

import type { AppointmentModel } from '../database';
import { getClient } from '../clients/clientRepository';
import { getService } from '../services/serviceRepository';
import { getWorker } from '../workers/workerRepository';
import { getAppointment } from './appointmentRepository';
import { getAppointmentServices } from './appointmentServiceRepository';

/** Turno con los nombres resueltos de sus servicios, cliente y profesional. */
export type AppointmentDetail = {
  appointment: AppointmentModel;
  serviceIds: string[];
  serviceNames: string[];
  clientName: string;
  /** Teléfono del cliente, si se puede leer (el trabajador no lo recibe). */
  clientPhone?: string;
  workerName: string;
};

/**
 * Lee un turno y resuelve los nombres que muestran el detalle y la edición. Si un servicio,
 * cliente o profesional ya no se puede leer (borrado o fuera del alcance), usa un texto de
 * reemplazo en lugar de fallar. Los errores del propio turno (no existe, sin permiso) sí se
 * propagan.
 */
export async function loadAppointmentDetail(
  profile: UserProfile,
  appointmentId: string
): Promise<AppointmentDetail> {
  const appointment = await getAppointment(profile, appointmentId);
  const bridge = await getAppointmentServices(profile, appointmentId);
  const serviceNames = await Promise.all(
    bridge.map(async (row) => {
      try {
        return (await getService(profile, row.serviceId)).name;
      } catch {
        return 'Servicio';
      }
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

  let workerName = 'Sin asignar';
  if (appointment.workerId) {
    try {
      workerName = (await getWorker(profile, appointment.workerId)).name;
    } catch {
      // Profesional no disponible: queda "Sin asignar".
    }
  }

  return {
    appointment,
    serviceIds: bridge.map((row) => row.serviceId),
    serviceNames,
    clientName,
    clientPhone,
    workerName,
  };
}

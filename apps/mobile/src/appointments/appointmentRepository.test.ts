import { beforeEach, describe, expect, it } from 'vitest';

import { ANA, CLARA, COLOR, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { resetMemoryDatabase } from '../test/memoryDatabase';
import {
  AppointmentValidationError,
  cancelAppointment,
  createAppointmentWithServices,
  getAppointment,
  setAppointmentStatus,
  updateAppointmentWithServices,
} from './appointmentRepository';
import { getAppointmentServices } from './appointmentServiceRepository';

const draft = (startTime: string, serviceIds = [CORTE], workerId = ANA) => ({
  date: '2030-01-10',
  startTime,
  serviceIds,
  workerId,
  clientId: CLARA,
});

beforeEach(async () => {
  await resetMemoryDatabase();
  await seedBusiness();
});

describe('createAppointmentWithServices', () => {
  it('suma las duraciones de los servicios y guarda la tabla puente con el precio de cada uno', async () => {
    const appt = await createAppointmentWithServices(owner, draft('10:00', [CORTE, COLOR]));

    expect(appt.startTime).toBe('10:00');
    expect(appt.endTime).toBe('11:30');
    expect(appt.status).toBe('created');
    const lines = await getAppointmentServices(owner, appt.id);
    expect(lines.map((l) => l.serviceId).sort()).toEqual([CORTE, COLOR].sort());
    expect(lines.find((l) => l.serviceId === COLOR)?.priceAmount).toBe(900000);
  });

  it('valida formato de fecha y hora, cliente, trabajador y servicios', async () => {
    const bad = { date: '10/01/2030', startTime: '9', serviceIds: [], workerId: '', clientId: '' };
    await expect(createAppointmentWithServices(owner, bad)).rejects.toBeInstanceOf(AppointmentValidationError);
    await expect(createAppointmentWithServices(owner, bad)).rejects.toMatchObject({
      messages: [
        'La fecha debe tener el formato AAAA-MM-DD.',
        'La hora de inicio debe tener el formato HH:mm.',
        'Elige un cliente.',
        'Elige un trabajador.',
        'Elige al menos un servicio.',
      ],
    });
  });

  it('el trabajador no puede crear turnos', async () => {
    await expect(createAppointmentWithServices(worker, draft('10:00'))).rejects.toThrow();
  });

  it('permite turnos solapados del mismo trabajador (atiende clientas intercaladas, 00034)', async () => {
    await createAppointmentWithServices(owner, draft('10:00'));
    await expect(createAppointmentWithServices(owner, draft('10:15'))).resolves.toBeTruthy();
  });

  it('cancelar conserva el turno con estado cancelado', async () => {
    const appt = await createAppointmentWithServices(owner, draft('10:00'));
    await cancelAppointment(owner, appt.id);
    expect((await getAppointment(owner, appt.id)).status).toBe('cancelled');
  });
});

describe('updateAppointmentWithServices', () => {
  it('no choca consigo mismo al editar y reemplaza los servicios', async () => {
    const appt = await createAppointmentWithServices(owner, draft('10:00'));

    await updateAppointmentWithServices(owner, appt.id, draft('10:00', [COLOR]));

    const saved = await getAppointment(owner, appt.id);
    expect(saved.endTime).toBe('11:00');
    const lines = await getAppointmentServices(owner, appt.id);
    expect(lines.map((l) => l.serviceId)).toEqual([COLOR]);
  });

  it('no deja un turno sin trabajador', async () => {
    const appt = await createAppointmentWithServices(owner, draft('10:00'));

    await expect(
      updateAppointmentWithServices(owner, appt.id, draft('10:00', [CORTE], '')),
    ).rejects.toMatchObject({ messages: ['Elige un trabajador.'] });
    expect((await getAppointment(owner, appt.id)).workerId).toBe(ANA);
  });

  it('permite mover un turno sobre otro del mismo trabajador', async () => {
    await createAppointmentWithServices(owner, draft('10:00'));
    const other = await createAppointmentWithServices(owner, draft('11:00'));

    await updateAppointmentWithServices(owner, other.id, draft('10:15'));
    expect((await getAppointment(owner, other.id)).startTime).toBe('10:15');
  });
});

describe('setAppointmentStatus', () => {
  it('reabre un turno finalizado aunque otro ocupe su horario', async () => {
    const first = await createAppointmentWithServices(owner, draft('10:00'));
    await setAppointmentStatus(owner, first.id, 'done');
    await createAppointmentWithServices(owner, draft('10:00'));

    await setAppointmentStatus(owner, first.id, 'created');
    expect((await getAppointment(owner, first.id)).status).toBe('created');
  });
});

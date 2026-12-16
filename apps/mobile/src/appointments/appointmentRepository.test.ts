import { beforeEach, describe, expect, it } from 'vitest';

import { ANA, CLARA, COLOR, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { resetMemoryDatabase } from '../test/memoryDatabase';
import {
  AppointmentOverlapError,
  AppointmentValidationError,
  cancelAppointment,
  createAppointmentWithServices,
  getAppointment,
  REOPEN_OVERLAP_MESSAGE,
  setAppointmentStatus,
  updateAppointmentWithServices,
} from './appointmentRepository';
import { getAppointmentServices } from './appointmentServiceRepository';

const draft = (startTime: string, serviceIds = [CORTE], workerId: string | null = ANA) => ({
  date: '2030-01-10',
  startTime,
  serviceIds,
  workerId: workerId ?? undefined,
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

  it('valida formato de fecha y hora, cliente y servicios', async () => {
    const bad = { date: '10/01/2030', startTime: '9', serviceIds: [], clientId: '' };
    await expect(createAppointmentWithServices(owner, bad)).rejects.toBeInstanceOf(AppointmentValidationError);
    await expect(createAppointmentWithServices(owner, bad)).rejects.toMatchObject({
      messages: [
        'La fecha debe tener el formato AAAA-MM-DD.',
        'La hora de inicio debe tener el formato HH:mm.',
        'Elige un cliente.',
        'Elige al menos un servicio.',
      ],
    });
  });

  it('el trabajador no puede crear turnos', async () => {
    await expect(createAppointmentWithServices(worker, draft('10:00'))).rejects.toThrow();
  });

  it('rechaza el solapamiento con otro turno del mismo trabajador y sugiere el primer horario libre', async () => {
    await createAppointmentWithServices(owner, draft('10:00'));

    const attempt = createAppointmentWithServices(owner, draft('10:15'));
    await expect(attempt).rejects.toBeInstanceOf(AppointmentOverlapError);
    await expect(attempt).rejects.toMatchObject({
      conflicts: [{ start_time: '10:00', end_time: '10:30' }],
      suggestedStart: '10:30',
    });
  });

  it('un turno sin asignar no compite por la agenda de nadie', async () => {
    await createAppointmentWithServices(owner, draft('10:00'));
    await expect(createAppointmentWithServices(owner, draft('10:00', [CORTE], null))).resolves.toBeTruthy();
  });

  it('un turno cancelado o finalizado libera el horario (F6)', async () => {
    const first = await createAppointmentWithServices(owner, draft('10:00'));
    await cancelAppointment(owner, first.id);
    const second = await createAppointmentWithServices(owner, draft('10:00'));

    await setAppointmentStatus(owner, second.id, 'done');
    await expect(createAppointmentWithServices(owner, draft('10:00'))).resolves.toBeTruthy();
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

  it('rechaza mover un turno sobre otro', async () => {
    await createAppointmentWithServices(owner, draft('10:00'));
    const other = await createAppointmentWithServices(owner, draft('11:00'));

    await expect(updateAppointmentWithServices(owner, other.id, draft('10:15'))).rejects.toBeInstanceOf(
      AppointmentOverlapError,
    );
  });
});

describe('setAppointmentStatus', () => {
  it('no deja reabrir un turno finalizado si su horario ya se ocupó (F6)', async () => {
    const first = await createAppointmentWithServices(owner, draft('10:00'));
    await setAppointmentStatus(owner, first.id, 'done');
    await createAppointmentWithServices(owner, draft('10:00'));

    await expect(setAppointmentStatus(owner, first.id, 'created')).rejects.toThrow(REOPEN_OVERLAP_MESSAGE);
  });
});

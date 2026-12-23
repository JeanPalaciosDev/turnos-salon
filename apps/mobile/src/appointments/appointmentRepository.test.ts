import { beforeEach, describe, expect, it } from 'vitest';

import { ANA, BETO, CLARA, COLOR, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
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
import { recordPayment } from './paymentRepository';

const draft = (startTime: string, serviceIds = [CORTE], workerId = ANA) => ({
  date: '2030-01-10',
  startTime,
  lines: serviceIds.map((serviceId) => ({ serviceId, workerId })),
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
    expect(lines.map((l) => l.serviceId)).toEqual([CORTE, COLOR]);
    expect(lines[1]?.priceAmount).toBe(900000);
  });

  it('cada servicio tiene su trabajador; el del primero es el principal del turno', async () => {
    const appt = await createAppointmentWithServices(owner, {
      ...draft('10:00'),
      lines: [
        { serviceId: CORTE, workerId: ANA },
        { serviceId: COLOR, workerId: BETO, priceAmount: 800000, priceCurrency: 'ARS' },
      ],
    });
    expect([appt.workerId, appt.serviceId]).toEqual([ANA, CORTE]);
    const lines = await getAppointmentServices(owner, appt.id);
    // Vacío = el principal: si el trabajador del turno cambia desde un teléfono viejo, lo sigue.
    expect(lines.map((l) => [l.workerId, l.priceAmount])).toEqual([[undefined, 500000], [BETO, 800000]]);
  });

  it('un servicio compartido suma su duración una sola vez y necesita personas distintas', async () => {
    const shared = (second: string) => ({
      ...draft('10:00'),
      lines: [ANA, second].map((workerId) => ({ serviceId: COLOR, workerId, priceAmount: 450000 })),
    });
    expect((await createAppointmentWithServices(owner, shared(BETO))).endTime).toBe('11:00');
    await expect(createAppointmentWithServices(owner, shared(ANA))).rejects.toMatchObject({
      messages: ['Un servicio compartido necesita trabajadores distintos.'],
    });
  });

  it('pide un trabajador para cada servicio y precios válidos', async () => {
    const lines = [
      { serviceId: CORTE, workerId: ANA },
      { serviceId: COLOR, workerId: '', priceAmount: NaN },
    ];
    await expect(createAppointmentWithServices(owner, { ...draft('10:00'), lines })).rejects.toMatchObject({
      messages: [
        'Elige un trabajador para cada servicio.',
        'Revisa los precios: deben ser un número mayor o igual a 0.',
      ],
    });
  });

  it('valida formato de fecha y hora, cliente y servicios', async () => {
    const bad = { date: '10/01/2030', startTime: '9', lines: [], clientId: '' };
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

  it('conserva las líneas que siguen, con su nuevo trabajador y precio', async () => {
    const appt = await createAppointmentWithServices(owner, draft('10:00', [CORTE, COLOR]));
    const [corte, color] = await getAppointmentServices(owner, appt.id);

    await updateAppointmentWithServices(owner, appt.id, {
      ...draft('10:00'),
      lines: [
        { id: corte.id, serviceId: CORTE, workerId: BETO },
        { id: color.id, serviceId: COLOR, workerId: ANA, priceAmount: 700000 },
      ],
    });

    const saved = await getAppointmentServices(owner, appt.id);
    expect(saved.map((l) => [l.id, l.workerId, l.priceAmount])).toEqual([
      [corte.id, undefined, 500000],
      [color.id, ANA, 700000],
    ]);
    expect((await getAppointment(owner, appt.id)).workerId).toBe(BETO);
  });

  it('no deja quitar un servicio con cobros, y no cambia nada', async () => {
    const appt = await createAppointmentWithServices(owner, draft('10:00', [CORTE, COLOR]));
    const [corte, color] = await getAppointmentServices(owner, appt.id);
    await recordPayment(owner, {
      appointmentId: appt.id, currency: 'ARS', method: 'cash', parts: [{ lineId: color.id, amount: 100 }],
    });
    const onlyCorte = { ...draft('12:00'), lines: [{ id: corte.id, serviceId: CORTE, workerId: ANA }] };

    await expect(updateAppointmentWithServices(owner, appt.id, onlyCorte)).rejects.toMatchObject({
      messages: ['No puedes quitar un servicio con cobros. Anula primero esos cobros.'],
    });
    expect((await getAppointment(owner, appt.id)).startTime).toBe('10:00');
    expect(await getAppointmentServices(owner, appt.id)).toHaveLength(2);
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

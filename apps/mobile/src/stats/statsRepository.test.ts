import { beforeEach, describe, expect, it } from 'vitest';

import { createAppointmentWithServices, setAppointmentStatus } from '../appointments/appointmentRepository';
import { getAppointmentServices } from '../appointments/appointmentServiceRepository';
import { recordPayment } from '../appointments/paymentRepository';
import { closeDay } from '../dayClosings/dayClosingRepository';
import { ANA, CLARA, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { resetMemoryDatabase } from '../test/memoryDatabase';
import { loadStats, statsFor } from './statsRepository';

const options = {
  period: { start: '2030-01-01', end: '2030-01-31' },
  previous: { start: '2029-12-01', end: '2029-12-31' },
  today: '2030-03-01',
  inactiveDays: 45,
};

async function finishedVisit(date: string, amount: number) {
  const appt = await createAppointmentWithServices(owner, {
    date,
    startTime: '10:00',
    lines: [{ serviceId: CORTE, workerId: ANA }],
    clientId: CLARA,
  });
  const [line] = await getAppointmentServices(owner, appt.id);
  await recordPayment(owner, {
    appointmentId: appt.id, currency: 'ARS', method: 'cash', parts: [{ lineId: line?.id, amount }],
  });
  await setAppointmentStatus(owner, appt.id, 'done');
}

beforeEach(async () => {
  await resetMemoryDatabase();
  await seedBusiness();
});

describe('loadStats', () => {
  it('solo los días cerrados entran en las cifras de cierres', async () => {
    await finishedVisit('2030-01-10', 500000);
    await finishedVisit('2030-01-11', 300000);
    await closeDay(owner, '2030-01-10', [
      { workerId: ANA, worked: true, commissionPaid: { ARS: 100000 }, salaryPaid: { ARS: 50000 } },
    ]);

    const data = await loadStats(owner, options);
    const stats = statsFor(data);
    expect(stats.closings).toMatchObject({ days: 1, collected: 500000, commissions: 100000, salaries: 50000, net: 350000 });
    expect(data.workerNames[ANA]).toBe('Ana');
    expect(data.currencies).toEqual(['ARS']);
    // Los turnos sí cuentan los dos días.
    expect(stats.appointments.top_clients[0]).toMatchObject({ id: CLARA, count: 2, total: 800000 });
  });

  it('un cliente sin visitas desde hace más del umbral aparece en "no vuelven"', async () => {
    await finishedVisit('2030-01-10', 500000);
    const data = await loadStats(owner, options);
    expect(statsFor(data).appointments.lapsed_clients).toEqual([{ id: CLARA, last_visit: '2030-01-10', days_since: 50 }]);
    expect(data.clients[CLARA]?.name).toBe('Clara');
  });

  it('un cliente con turno agendado no cuenta como que no vuelve', async () => {
    await finishedVisit('2030-01-10', 500000);
    await createAppointmentWithServices(owner, {
      date: '2030-03-05',
      startTime: '10:00',
      lines: [{ serviceId: CORTE, workerId: ANA }],
      clientId: CLARA,
    });
    const stats = statsFor(await loadStats(owner, options));
    expect(stats.appointments.lapsed_clients).toEqual([]);
  });

  it('con un pago en otra moneda ofrece su chip, y "Solo USD" no necesita tasa', async () => {
    await finishedVisit('2030-01-10', 500000);
    await closeDay(owner, '2030-01-10', [
      { workerId: ANA, worked: true, commissionPaid: { ARS: 100000, USD: 2000 }, salaryPaid: {} },
    ]);
    const data = await loadStats(owner, options);
    expect(data.currencies).toEqual(['ARS', 'USD']);
    // Sin tasa del USD, el total no puede convertir ese día.
    expect(statsFor(data).closings).toMatchObject({ days: 0, skipped_days: 1 });
    expect(statsFor(data, 'USD').closings).toMatchObject({
      currency: 'USD',
      days: 1,
      collected: 0,
      commissions: 2000,
      net: -2000,
    });
    expect(statsFor(data, 'USD').appointments.top_clients).toEqual([]);
    expect(statsFor(data, 'ARS').appointments.top_clients[0]).toMatchObject({ id: CLARA, total: 500000 });
  });

  it('el trabajador no ve estadísticas', async () => {
    await expect(loadStats(worker, options)).rejects.toThrow('Solo la cuenta owner puede ver las estadísticas.');
  });
});

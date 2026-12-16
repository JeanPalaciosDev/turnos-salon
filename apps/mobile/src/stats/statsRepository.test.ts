import { beforeEach, describe, expect, it } from 'vitest';

import { createAppointmentWithServices, setAppointmentStatus } from '../appointments/appointmentRepository';
import { recordPayment } from '../appointments/paymentRepository';
import { closeDay } from '../dayClosings/dayClosingRepository';
import { ANA, CLARA, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { resetMemoryDatabase } from '../test/memoryDatabase';
import { loadStats } from './statsRepository';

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
    serviceIds: [CORTE],
    workerId: ANA,
    clientId: CLARA,
  });
  await recordPayment(owner, { appointmentId: appt.id, amount, currency: 'ARS', method: 'cash' });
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
      { workerId: ANA, worked: true, commissionFinal: 100000, commissionCurrency: 'ARS', salary: 50000, salaryCurrency: 'ARS' },
    ]);

    const stats = await loadStats(owner, options);
    expect(stats.closings).toMatchObject({ days: 1, collected: 500000, commissions: 100000, salaries: 50000, net: 350000 });
    expect(stats.workerNames[ANA]).toBe('Ana');
    // Los turnos sí cuentan los dos días.
    expect(stats.appointments.top_clients[0]).toMatchObject({ id: CLARA, count: 2, total: 800000 });
  });

  it('un cliente sin visitas desde hace más del umbral aparece en "no vuelven"', async () => {
    await finishedVisit('2030-01-10', 500000);
    const stats = await loadStats(owner, options);
    expect(stats.appointments.lapsed_clients).toEqual([{ id: CLARA, last_visit: '2030-01-10', days_since: 50 }]);
    expect(stats.clients[CLARA]?.name).toBe('Clara');
  });

  it('un cliente con turno agendado no cuenta como que no vuelve', async () => {
    await finishedVisit('2030-01-10', 500000);
    await createAppointmentWithServices(owner, {
      date: '2030-03-05',
      startTime: '10:00',
      serviceIds: [CORTE],
      workerId: ANA,
      clientId: CLARA,
    });
    const stats = await loadStats(owner, options);
    expect(stats.appointments.lapsed_clients).toEqual([]);
  });

  it('el trabajador no ve estadísticas', async () => {
    await expect(loadStats(worker, options)).rejects.toThrow('Solo la cuenta owner puede ver las estadísticas.');
  });
});

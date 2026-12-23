import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { TABLES } from '@turnos/models';

import { createAppointmentWithServices, setAppointmentStatus } from '../appointments/appointmentRepository';
import { ANA, BUSINESS_ID, CLARA, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { database, resetMemoryDatabase } from '../test/memoryDatabase';
import { closeDay } from './dayClosingRepository';
import { observeMyDayClosingLines } from './myDaysRepository';

const DAY = '2030-01-10';
const BETO = 'a0000000-0000-4000-8000-000000000002';

beforeEach(async () => {
  await resetMemoryDatabase();
  await seedBusiness();
  // Beto, otro trabajador, para comprobar que Ana no ve su línea.
  await database.write(() =>
    database.batch(
      database.get(TABLES.WORKERS).prepareCreateFromDirtyRaw({
        id: BETO, _status: 'synced', _changed: '', updated_at: 0, sync_version: 1,
        business_id: BUSINESS_ID, name: 'Beto', commission_type: 'percentage', commission_value: 0,
        is_active: true, is_deleted: false,
      }),
    ),
  );
  const appt = await createAppointmentWithServices(owner, {
    date: DAY,
    startTime: '10:00',
    lines: [{ serviceId: CORTE, workerId: ANA }],
    clientId: CLARA,
  });
  await setAppointmentStatus(owner, appt.id, 'done');
  await closeDay(owner, DAY, []);
});

const myLines = (startIso: string, endIso: string) =>
  firstValueFrom(observeMyDayClosingLines(worker, startIso, endIso));

describe('observeMyDayClosingLines', () => {
  it('el trabajador ve solo su línea del mes, con la fecha del cierre', async () => {
    const lines = await myLines('2030-01-01', '2030-01-31');
    expect(lines).toHaveLength(1);
    expect(lines[0]?.workerId).toBe(ANA);
    expect(lines[0]?.closingDate).toBe(DAY);
  });

  it('filtra por mes', async () => {
    expect(await myLines('2030-02-01', '2030-02-28')).toHaveLength(0);
  });

  it('el dueño no usa "Mis días"', () => {
    expect(() => observeMyDayClosingLines(owner, '2030-01-01', '2030-01-31')).toThrow();
  });
});

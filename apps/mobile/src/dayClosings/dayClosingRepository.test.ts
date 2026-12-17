import { beforeEach, describe, expect, it } from 'vitest';
import { TABLES } from '@turnos/models';

import type { BusinessConfigModel, DayClosingLineModel, DayClosingModel } from '../database';
import { createAppointmentWithServices, setAppointmentStatus } from '../appointments/appointmentRepository';
import { recordPayment } from '../appointments/paymentRepository';
import { ANA, BUSINESS_ID, CLARA, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { database, resetMemoryDatabase } from '../test/memoryDatabase';
import {
  closeDay,
  DayClosingValidationError,
  loadDayClosing,
  refreshDayClosingFromCurrent,
  updateDayClosing,
} from './dayClosingRepository';

const DAY = '2030-01-10';
let appointmentId: string;

beforeEach(async () => {
  await resetMemoryDatabase();
  await seedBusiness();
  // Con las comisiones apagadas el cierre las deja en 0; aquí se prueban encendidas.
  const business = await database.get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG).find(BUSINESS_ID);
  await database.write(() => business.update((record) => record._setRaw('commissions_enabled', true)));
  const appt = await createAppointmentWithServices(owner, {
    date: DAY,
    startTime: '10:00',
    serviceIds: [CORTE],
    workerId: ANA,
    clientId: CLARA,
  });
  appointmentId = appt.id;
});

async function finishWithPayment(amount = 500000) {
  await recordPayment(owner, { appointmentId, amount, currency: 'ARS', method: 'cash' });
  await setAppointmentStatus(owner, appointmentId, 'done');
}

const closings = () => database.get<DayClosingModel>(TABLES.DAY_CLOSINGS).query().fetch();
const lines = () => database.get<DayClosingLineModel>(TABLES.DAY_CLOSING_LINES).query().fetch();

const anaInput = (extra: Partial<Parameters<typeof closeDay>[2][number]> = {}) => ({
  workerId: ANA,
  worked: true,
  commissionPaid: { ARS: 150000 },
  salaryPaid: { ARS: 100000 },
  ...extra,
});

describe('closeDay', () => {
  it('escribe el cierre y todas sus líneas juntos, con lo cobrado congelado', async () => {
    await finishWithPayment();
    const closing = await closeDay(owner, DAY, [anaInput({ note: '  Ajuste acordado ' })]);

    expect(closing.closingDate).toBe(DAY);
    expect(closing.collected).toEqual({ ARS: 500000 });
    expect(closing.collectedByMethod).toEqual({ cash: { ARS: 500000 } });
    expect(closing.closedBy).toBe(owner.id);

    const [ana] = await lines();
    expect(await lines()).toHaveLength(1);
    expect(ana?.closingId).toBe(closing.id);
    expect(ana?.collected).toEqual({ ARS: 500000 });
    // Ana tiene 40 %: la calculada queda como referencia y la pagada es la editada.
    expect(ana?.commissionCalculated).toEqual({ ARS: 200000 });
    expect(ana?.commissionPaid).toEqual({ ARS: 150000 });
    expect(ana?.note).toBe('Ajuste acordado');
  });

  it('el trabajador no puede cerrar el día', async () => {
    await finishWithPayment();
    await expect(closeDay(worker, DAY, [])).rejects.toThrow('Solo la cuenta owner puede cerrar el día.');
    expect(await closings()).toHaveLength(0);
  });

  it('se niega si quedan turnos sin estado de fin', async () => {
    await expect(closeDay(owner, DAY, [])).rejects.toBeInstanceOf(DayClosingValidationError);
    expect(await closings()).toHaveLength(0);
  });

  it('no cierra dos veces el mismo día', async () => {
    await finishWithPayment();
    await closeDay(owner, DAY, []);
    await expect(closeDay(owner, DAY, [])).rejects.toThrow('Este día ya está cerrado.');
  });

  it('rechaza montos negativos e ilegibles', async () => {
    await finishWithPayment();
    await expect(closeDay(owner, DAY, [anaInput({ salaryPaid: { ARS: -1 } })])).rejects.toBeInstanceOf(
      DayClosingValidationError,
    );
    await expect(closeDay(owner, DAY, [anaInput({ commissionPaid: { ARS: Number.NaN } })])).rejects.toBeInstanceOf(
      DayClosingValidationError,
    );
  });

  it('guarda comisión y salario en varias monedas, sin los montos en 0', async () => {
    await finishWithPayment();
    await closeDay(owner, DAY, [
      anaInput({ commissionPaid: { ARS: 100000, usd: 2000 }, salaryPaid: { ARS: 0, USD: 500 } }),
    ]);
    const [ana] = await lines();
    expect(ana?.commissionPaid).toEqual({ ARS: 100000, USD: 2000 });
    expect(ana?.salaryPaid).toEqual({ USD: 500 });
  });
});

describe('updateDayClosing', () => {
  it('cambia comisión, salario, nota y "Trabajó hoy" sin tocar tasas ni cobrado', async () => {
    await finishWithPayment();
    const closing = await closeDay(owner, DAY, [anaInput()]);
    const ratesBefore = closing.exchangeRatesRaw;

    await updateDayClosing(owner, closing.id, [
      anaInput({ commissionPaid: { ARS: 180000, USD: 100 }, note: 'Corrección' }),
    ]);
    let [ana] = await lines();
    expect(ana?.commissionPaid).toEqual({ ARS: 180000, USD: 100 });
    expect(ana?.note).toBe('Corrección');
    expect(ana?.collected).toEqual({ ARS: 500000 });

    // Sin "Trabajó hoy", comisión y salario quedan vacíos.
    await updateDayClosing(owner, closing.id, [anaInput({ worked: false })]);
    [ana] = await lines();
    expect(ana).toMatchObject({ worked: false, commissionPaid: {}, salaryPaid: {} });

    const [saved] = await closings();
    expect(saved?.exchangeRatesRaw).toBe(ratesBefore);
    expect(saved?.collected).toEqual({ ARS: 500000 });
  });
});

describe('refreshDayClosingFromCurrent', () => {
  it('actualiza cobrado y comisión calculada, y conserva lo editado', async () => {
    await finishWithPayment();
    const closing = await closeDay(owner, DAY, [anaInput()]);

    // Un cobro registrado tarde.
    await recordPayment(owner, { appointmentId, amount: 100000, currency: 'ARS', method: 'transfer' });
    await refreshDayClosingFromCurrent(owner, closing.id);

    const [saved] = await closings();
    expect(saved?.collected).toEqual({ ARS: 600000 });
    expect(saved?.collectedByMethod).toEqual({ cash: { ARS: 500000 }, transfer: { ARS: 100000 } });
    const [ana] = await lines();
    expect(ana?.commissionCalculated).toEqual({ ARS: 240000 });
    expect(ana?.commissionPaid).toEqual({ ARS: 150000 });
  });
});

describe('loadDayClosing', () => {
  it('sin cierre devuelve la propuesta; con cierre, lo guardado', async () => {
    await finishWithPayment();
    const draft = await loadDayClosing(owner, DAY);
    expect(draft.closingId).toBeNull();
    expect(draft.lines[0]).toMatchObject({ worker_name: 'Ana', commission_paid: { ARS: 200000 } });

    await closeDay(owner, DAY, [anaInput()]);
    const closed = await loadDayClosing(owner, DAY);
    expect(closed.closingId).not.toBeNull();
    expect(closed.lines[0]).toMatchObject({
      worker_name: 'Ana',
      commission_paid: { ARS: 150000 },
      salary_paid: { ARS: 100000 },
    });
  });
});

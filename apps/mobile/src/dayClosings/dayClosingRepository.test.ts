import { beforeEach, describe, expect, it } from 'vitest';
import { TABLES } from '@turnos/models';

import type { BusinessConfigModel, DayClosingLineModel, DayClosingModel } from '../database';
import {
  createAppointmentWithServices,
  setAppointmentStatus,
  updateAppointmentWithServices,
} from '../appointments/appointmentRepository';
import { getAppointmentServices } from '../appointments/appointmentServiceRepository';
import { recordPayment } from '../appointments/paymentRepository';
import { ANA, BETO, BUSINESS_ID, CLARA, COLOR, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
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
    lines: [{ serviceId: CORTE, workerId: ANA }],
    clientId: CLARA,
  });
  appointmentId = appt.id;
});

/** Cobro del primer servicio del turno. */
async function collect(amount: number, method: 'cash' | 'transfer' = 'cash') {
  const [line] = await getAppointmentServices(owner, appointmentId);
  await recordPayment(owner, { appointmentId, currency: 'ARS', method, parts: [{ lineId: line?.id, amount }] });
}

async function finishWithPayment(amount = 500000) {
  await collect(amount);
  await setAppointmentStatus(owner, appointmentId, 'done');
}

const closings = () => database.get<DayClosingModel>(TABLES.DAY_CLOSINGS).query().fetch();
/** Líneas de todos los cierres; la de Ana primero. */
const lines = async () =>
  (await database.get<DayClosingLineModel>(TABLES.DAY_CLOSING_LINES).query().fetch()).sort((a, b) =>
    a.workerId.localeCompare(b.workerId),
  );

const anaInput = (extra: Partial<Parameters<typeof closeDay>[2][number]> = {}) => ({
  workerId: ANA,
  worked: true,
  commissionPaid: { ARS: 150000 },
  salaryPaid: { ARS: 100000 },
  ...extra,
});

describe('turno con varios trabajadores', () => {
  it('cada uno recibe lo cobrado de su servicio, y cambiar quién lo hizo mueve el dinero', async () => {
    const [corte] = await getAppointmentServices(owner, appointmentId);
    const draft = (colorWorker: string, colorId?: string) => ({
      date: DAY,
      startTime: '10:00',
      clientId: CLARA,
      lines: [
        { id: corte.id, serviceId: CORTE, workerId: ANA },
        { id: colorId, serviceId: COLOR, workerId: colorWorker },
      ],
    });
    await updateAppointmentWithServices(owner, appointmentId, draft(BETO));
    const color = (await getAppointmentServices(owner, appointmentId)).find((l) => l.serviceId === COLOR);
    if (!color) throw new Error('sin color');
    await recordPayment(owner, {
      appointmentId, currency: 'ARS', method: 'cash',
      parts: [{ lineId: corte.id, amount: 500000 }, { lineId: color.id, amount: 900000 }],
    });
    await setAppointmentStatus(owner, appointmentId, 'done');

    const byWorker = async () => {
      const day = await loadDayClosing(owner, DAY);
      expect(day.collected).toEqual({ ARS: 1400000 });
      return Object.fromEntries(
        day.lines.map((l) => [l.worker_id, [l.appointments_done, l.collected.ARS ?? 0, l.commission_calculated.ARS ?? 0]]),
      );
    };
    expect(await byWorker()).toEqual({ [ANA]: [1, 500000, 200000], [BETO]: [1, 900000, 90000] });

    await updateAppointmentWithServices(owner, appointmentId, draft(ANA, color.id));
    expect(await byWorker()).toEqual({ [ANA]: [1, 1400000, 560000], [BETO]: [0, 0, 0] });
  });
});

describe('closeDay', () => {
  it('escribe el cierre y todas sus líneas juntos, con lo cobrado congelado', async () => {
    await finishWithPayment();
    const closing = await closeDay(owner, DAY, [anaInput({ note: '  Ajuste acordado ' })]);

    expect(closing.closingDate).toBe(DAY);
    expect(closing.collected).toEqual({ ARS: 500000 });
    expect(closing.collectedByMethod).toEqual({ cash: { ARS: 500000 } });
    expect(closing.closedBy).toBe(owner.id);

    const [ana, beto] = await lines();
    // Beto está activo: entra aunque no tuvo turnos, como que no trabajó.
    expect(await lines()).toHaveLength(2);
    expect(beto).toMatchObject({ workerId: BETO, worked: false, salaryPaid: {} });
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
    await collect(100000, 'transfer');
    await refreshDayClosingFromCurrent(owner, closing.id);

    const [saved] = await closings();
    expect(saved?.collected).toEqual({ ARS: 600000 });
    expect(saved?.collectedByMethod).toEqual({ cash: { ARS: 500000 }, transfer: { ARS: 100000 } });
    const [ana] = await lines();
    expect(ana?.commissionCalculated).toEqual({ ARS: 240000 });
    expect(ana?.commissionPaid).toEqual({ ARS: 150000 });

    // El corte lo hizo Beto, que figuraba sin turnos: pasa a "Trabajó hoy" con su comisión.
    const [corte] = await getAppointmentServices(owner, appointmentId);
    await updateAppointmentWithServices(owner, appointmentId, {
      date: DAY,
      startTime: '10:00',
      clientId: CLARA,
      lines: [{ id: corte.id, serviceId: CORTE, workerId: BETO }],
    });
    expect((await lines())[1]?.worked).toBe(false);
    await refreshDayClosingFromCurrent(owner, closing.id);
    const beto = (await lines())[1];
    expect(beto).toMatchObject({ workerId: BETO, worked: true, appointmentsDone: 1 });
    expect(beto?.commissionPaid).toEqual(beto?.commissionCalculated);
    expect(beto?.commissionPaid.ARS).toBeGreaterThan(0);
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

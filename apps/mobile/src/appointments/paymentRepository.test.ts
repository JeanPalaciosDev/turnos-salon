import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { TABLES } from '@turnos/models';

import type { PaymentModel } from '../database';
import { ANA, BETO, CLARA, COLOR, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { database, resetMemoryDatabase } from '../test/memoryDatabase';
import { createAppointmentWithServices } from './appointmentRepository';
import { getAppointmentServices } from './appointmentServiceRepository';
import {
  observePaymentsForAppointment,
  type PaymentPart,
  PaymentValidationError,
  recordPayment,
  voidPayment,
} from './paymentRepository';

let appointmentId: string;
let corteLine: string;
let colorLine: string;

const draft = (parts: PaymentPart[], currency = 'ARS') => ({
  appointmentId,
  currency,
  method: 'cash' as const,
  parts,
});
const corte = (amount: number, currency?: string) => draft([{ lineId: corteLine, amount }], currency);

beforeEach(async () => {
  await resetMemoryDatabase();
  await seedBusiness();
  const appt = await createAppointmentWithServices(owner, {
    date: '2030-01-10',
    startTime: '10:00',
    lines: [
      { serviceId: CORTE, workerId: ANA },
      { serviceId: COLOR, workerId: BETO },
    ],
    clientId: CLARA,
  });
  appointmentId = appt.id;
  [corteLine, colorLine] = (await getAppointmentServices(owner, appt.id)).map((l) => l.id) as [string, string];
});

// Primera emisión del observable; firstValueFrom cierra la suscripción al recibirla.
const activePayments = () => firstValueFrom(observePaymentsForAppointment(owner, appointmentId));

describe('recordPayment', () => {
  it('guarda el monto entero en su moneda real, sin tipo de cambio (F9)', async () => {
    const [payment] = await recordPayment(owner, corte(1500, 'usd'));
    if (!payment) throw new Error('sin cobro');

    expect(payment.appointmentServiceId).toBe(corteLine);
    expect(payment.amount).toBe(1500);
    expect(payment.currency).toBe('USD');
    expect(payment.exchangeRate).toBeUndefined();
    expect(payment.isDeleted).toBe(false);
  });

  it('admite varios cobros de un mismo servicio, en distintas monedas', async () => {
    await recordPayment(owner, corte(500000));
    await recordPayment(owner, { ...corte(10, 'USD'), method: 'card' });

    expect((await activePayments()).map((p) => p.currency).sort()).toEqual(['ARS', 'USD']);
  });

  it('un cobro de varios servicios guarda lo de cada uno y los une', async () => {
    const parts = [{ lineId: corteLine, amount: 300 }, { lineId: colorLine, amount: 700 }];
    const payments = await recordPayment(owner, draft(parts));

    expect(payments.map((p) => [p.appointmentServiceId, p.amount])).toEqual([[corteLine, 300], [colorLine, 700]]);
    expect(payments[0]?.paymentGroupId).toBeTruthy();
    expect(payments[1]?.paymentGroupId).toBe(payments[0]?.paymentGroupId);
  });

  it('pide a qué servicio del turno corresponde', async () => {
    for (const parts of [[], [{ amount: 100 }], [{ lineId: 'de-otro-turno', amount: 100 }]]) {
      await expect(recordPayment(owner, draft(parts))).rejects.toMatchObject({
        messages: ['Elige qué servicio se cobra.'],
      });
    }
  });

  it('rechaza montos no enteros o no positivos', async () => {
    for (const amount of [0, -5, 12.5]) {
      await expect(recordPayment(owner, corte(amount))).rejects.toBeInstanceOf(PaymentValidationError);
    }
  });

  it('el trabajador no registra ni ve cobros', async () => {
    await expect(recordPayment(worker, corte(100))).rejects.toThrow('Solo la cuenta owner puede registrar cobros.');
    expect(() => observePaymentsForAppointment(worker, appointmentId)).toThrow();
  });

  it('sin moneda base conocida no registra el cobro (F5)', async () => {
    await database.write(async () => {
      const business = await database.get(TABLES.BUSINESS_CONFIG).find(owner.business_id);
      await business.destroyPermanently();
    });

    await expect(recordPayment(owner, corte(100))).rejects.toThrow('moneda');
  });
});

describe('voidPayment', () => {
  it('anula con borrado lógico: el cobro sigue en la base pero sale del listado', async () => {
    const [payment] = await recordPayment(owner, corte(100));
    if (!payment) throw new Error('sin cobro');

    await voidPayment(owner, payment.id);

    const stored = await database.get<PaymentModel>(TABLES.PAYMENTS).find(payment.id);
    expect(stored.isDeleted).toBe(true);
    expect(await activePayments()).toEqual([]);
    await expect(voidPayment(owner, payment.id)).rejects.toThrow();
  });

  it('anula solo ese cobro, aunque se registrara junto con otros', async () => {
    await recordPayment(owner, corte(50));
    const parts = [{ lineId: corteLine, amount: 300 }, { lineId: colorLine, amount: 700 }];
    const [first] = await recordPayment(owner, draft(parts));
    if (!first) throw new Error('sin cobro');

    await voidPayment(owner, first.id);
    expect((await activePayments()).map((p) => p.amount).sort((a, b) => a - b)).toEqual([50, 700]);
  });
});

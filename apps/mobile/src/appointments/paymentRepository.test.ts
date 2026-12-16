import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { TABLES } from '@turnos/models';

import type { PaymentModel } from '../database';
import { ANA, CLARA, CORTE, owner, seedBusiness, worker } from '../test/fixtures';
import { database, resetMemoryDatabase } from '../test/memoryDatabase';
import { createAppointmentWithServices } from './appointmentRepository';
import { observePaymentsForAppointment, PaymentValidationError, recordPayment, voidPayment } from './paymentRepository';

let appointmentId: string;

beforeEach(async () => {
  await resetMemoryDatabase();
  await seedBusiness();
  const appt = await createAppointmentWithServices(owner, {
    date: '2030-01-10',
    startTime: '10:00',
    serviceIds: [CORTE],
    workerId: ANA,
    clientId: CLARA,
  });
  appointmentId = appt.id;
});

// Primera emisión del observable; firstValueFrom cierra la suscripción al recibirla.
const activePayments = () => firstValueFrom(observePaymentsForAppointment(owner, appointmentId));

describe('recordPayment', () => {
  it('guarda el monto entero en su moneda real, sin tipo de cambio (F9)', async () => {
    const payment = await recordPayment(owner, { appointmentId, amount: 1500, currency: 'usd', method: 'cash' });

    expect(payment.amount).toBe(1500);
    expect(payment.currency).toBe('USD');
    expect(payment.exchangeRate).toBeUndefined();
    expect(payment.isDeleted).toBe(false);
  });

  it('admite varios cobros por turno, en distintas monedas', async () => {
    await recordPayment(owner, { appointmentId, amount: 500000, currency: 'ARS', method: 'cash' });
    await recordPayment(owner, { appointmentId, amount: 10, currency: 'USD', method: 'card' });

    expect((await activePayments()).map((p) => p.currency).sort()).toEqual(['ARS', 'USD']);
  });

  it('rechaza montos no enteros o no positivos', async () => {
    for (const amount of [0, -5, 12.5]) {
      await expect(
        recordPayment(owner, { appointmentId, amount, currency: 'ARS', method: 'cash' }),
      ).rejects.toBeInstanceOf(PaymentValidationError);
    }
  });

  it('el trabajador no registra ni ve cobros', async () => {
    await expect(
      recordPayment(worker, { appointmentId, amount: 100, currency: 'ARS', method: 'cash' }),
    ).rejects.toThrow('Solo la cuenta owner puede registrar cobros.');
    expect(() => observePaymentsForAppointment(worker, appointmentId)).toThrow();
  });

  it('sin moneda base conocida no registra el cobro (F5)', async () => {
    await database.write(async () => {
      const business = await database.get(TABLES.BUSINESS_CONFIG).find(owner.business_id);
      await business.destroyPermanently();
    });

    await expect(
      recordPayment(owner, { appointmentId, amount: 100, currency: 'ARS', method: 'cash' }),
    ).rejects.toThrow();
  });
});

describe('voidPayment', () => {
  it('anula con borrado lógico: el cobro sigue en la base pero sale del listado', async () => {
    const payment = await recordPayment(owner, { appointmentId, amount: 100, currency: 'ARS', method: 'cash' });

    await voidPayment(owner, payment.id);

    const stored = await database.get<PaymentModel>(TABLES.PAYMENTS).find(payment.id);
    expect(stored.isDeleted).toBe(true);
    expect(await activePayments()).toEqual([]);
    await expect(voidPayment(owner, payment.id)).rejects.toThrow();
  });
});

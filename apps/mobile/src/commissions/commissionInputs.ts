import { Q } from '@nozbe/watermelondb';
import {
  type AppointmentLine,
  comparablePriceWeights,
  type CommissionRule,
  type ExchangeRates,
  type LinePayment,
  parseExchangeRates,
  type PaymentMethod,
  type UserProfile,
  type WorkerCommissionConfig,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { linesByAppointment } from '../appointments/appointmentServiceRepository';
import {
  database,
  type AppointmentModel,
  type AppointmentServiceModel,
  type BusinessConfigModel,
  type PaymentModel,
  type WorkerModel,
  type WorkerServiceCommissionModel,
} from '../database';

/**
 * Lecturas compartidas por Comisiones y el Cierre del día: tasas, cobros y servicios de los
 * turnos y reglas de comisión de cada trabajador. Solo leen; el permiso lo revalida quien llama.
 */

/** Tasas del dueño desde la base local (F9). Null si no hay o business_config no llegó. */
export async function readExchangeRates(profile: UserProfile): Promise<ExchangeRates | null> {
  try {
    const business = await database
      .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
      .find(profile.business_id);
    const raw = business._getRaw('exchange_rates');
    return parseExchangeRates(typeof raw === 'string' ? raw : null);
  } catch {
    return null;
  }
}

/** Si el negocio usa comisiones (business_config.commissions_enabled). False si no llegó. */
export async function readCommissionsEnabled(profile: UserProfile): Promise<boolean> {
  try {
    const business = await database
      .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
      .find(profile.business_id);
    return business._getRaw('commissions_enabled') === true;
  } catch {
    return false;
  }
}

/**
 * Servicios de un turno para el dominio: quién hace cada uno y su precio comparable, que solo pesa
 * para repartir los cobros que no dicen qué servicio pagan.
 */
export function toAppointmentLines(
  rows: Pick<
    AppointmentServiceModel,
    'id' | 'serviceId' | 'workerId' | 'priceAmount' | 'priceCurrency'
  >[],
  rates: ExchangeRates | null,
  baseCurrency: string
): AppointmentLine[] {
  const weights = comparablePriceWeights(
    rows.map((row) => ({ amount: row.priceAmount ?? 0, currency: row.priceCurrency || baseCurrency })),
    rates,
    baseCurrency
  );
  return rows.map((row, i) => ({
    line_id: row.id,
    service_id: row.serviceId,
    worker_id: row.workerId,
    price_weight: weights[i] ?? 0,
  }));
}

export function toLinePayment(payment: PaymentModel): LinePayment & { method: PaymentMethod } {
  return {
    amount: payment.amount,
    currency: payment.currency,
    method: payment.method as PaymentMethod,
    is_deleted: payment.isDeleted,
    line_id: payment.appointmentServiceId,
  };
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(key(row)) ?? [];
    list.push(row);
    map.set(key(row), list);
  }
  return map;
}

/** Los turnos con sus servicios y cobros activos, listos para repartir lo cobrado (splitByWorker). */
export async function loadLinesAndPayments(
  profile: UserProfile,
  appointments: AppointmentModel[],
  rates: ExchangeRates | null,
  baseCurrency: string
) {
  const byAppointments = [
    Q.where('business_id', profile.business_id),
    Q.where('is_deleted', false),
    Q.where('appointment_id', Q.oneOf(appointments.map((a) => a.id))),
  ];
  const [payments, services] = await Promise.all([
    database.get<PaymentModel>(TABLES.PAYMENTS).query(...byAppointments).fetch(),
    database.get<AppointmentServiceModel>(TABLES.APPOINTMENT_SERVICES).query(...byAppointments).fetch(),
  ]);
  const paymentsByAppointment = groupBy(payments, (p) => p.appointmentId);
  const lines = linesByAppointment(services);
  return appointments.map((appointment) => ({
    appointment_id: appointment.id,
    worker_id: appointment.workerId,
    lines: toAppointmentLines(lines.get(appointment.id) ?? [], rates, baseCurrency),
    payments: (paymentsByAppointment.get(appointment.id) ?? []).map(toLinePayment),
  }));
}

/** Trabajadores del negocio (activos e inactivos) y la configuración de comisión de cada uno. */
export async function loadWorkersWithCommission(profile: UserProfile): Promise<{
  workers: WorkerModel[];
  configFor: (worker: WorkerModel) => WorkerCommissionConfig;
}> {
  const [workers, overrides] = await Promise.all([
    database
      .get<WorkerModel>(TABLES.WORKERS)
      .query(Q.where('business_id', profile.business_id), Q.where('is_deleted', false))
      .fetch(),
    database
      .get<WorkerServiceCommissionModel>(TABLES.WORKER_SERVICE_COMMISSIONS)
      .query(Q.where('business_id', profile.business_id), Q.where('is_deleted', false))
      .fetch(),
  ]);

  const overridesByWorker = new Map<string, Record<string, CommissionRule>>();
  for (const row of overrides) {
    const forWorker = overridesByWorker.get(row.workerId) ?? {};
    forWorker[row.serviceId] = {
      commission_type: row.commissionType,
      commission_value: row.commissionValue,
      commission_currency: row.commissionCurrency,
    };
    overridesByWorker.set(row.workerId, forWorker);
  }

  return {
    workers,
    configFor: (worker) => ({
      worker_id: worker.id,
      default_rule: {
        commission_type: worker.commissionType,
        commission_value: worker.commissionValue,
        commission_currency: worker.commissionCurrency,
      },
      overrides: overridesByWorker.get(worker.id) ?? {},
    }),
  };
}

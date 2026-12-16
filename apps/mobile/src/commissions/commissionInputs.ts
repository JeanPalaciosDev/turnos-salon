import { Q } from '@nozbe/watermelondb';
import {
  comparablePriceWeights,
  type CommissionableServiceLine,
  type CommissionRule,
  type ExchangeRates,
  parseExchangeRates,
  type UserProfile,
  type WorkerCommissionConfig,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import {
  database,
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

/** Peso de cada servicio del turno en el reparto de lo cobrado (precio snapshot comparable). */
export function serviceWeights(
  rows: AppointmentServiceModel[],
  rates: ExchangeRates | null,
  baseCurrency: string
): CommissionableServiceLine[] {
  const weights = comparablePriceWeights(
    rows.map((row) => ({ amount: row.priceAmount ?? 0, currency: row.priceCurrency ?? baseCurrency })),
    rates,
    baseCurrency
  );
  return rows.map((row, i) => ({ service_id: row.serviceId, price_weight: weights[i] ?? 0 }));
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

/** Cobros activos y filas puente activas de los turnos, agrupados por turno. */
export async function loadPaymentsAndServices(
  profile: UserProfile,
  appointmentIds: string[]
): Promise<{
  paymentsByAppointment: Map<string, PaymentModel[]>;
  servicesByAppointment: Map<string, AppointmentServiceModel[]>;
}> {
  if (appointmentIds.length === 0) {
    return { paymentsByAppointment: new Map(), servicesByAppointment: new Map() };
  }
  const byAppointments = [
    Q.where('business_id', profile.business_id),
    Q.where('is_deleted', false),
    Q.where('appointment_id', Q.oneOf(appointmentIds)),
  ];
  const [payments, bridges] = await Promise.all([
    database.get<PaymentModel>(TABLES.PAYMENTS).query(...byAppointments).fetch(),
    database.get<AppointmentServiceModel>(TABLES.APPOINTMENT_SERVICES).query(...byAppointments).fetch(),
  ]);
  return {
    paymentsByAppointment: groupBy(payments, (p) => p.appointmentId),
    servicesByAppointment: groupBy(bridges, (b) => b.appointmentId),
  };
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

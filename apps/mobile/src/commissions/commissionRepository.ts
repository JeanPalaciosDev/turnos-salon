import { Q } from '@nozbe/watermelondb';
import {
  areCommissionsEnabled,
  buildDashboardSummary,
  calculateWorkerCommission,
  canViewCommissions,
  canViewDashboard,
  comparablePriceWeights,
  type CommissionableAppointment,
  type CommissionRule,
  type DashboardSummary,
  type ExchangeRates,
  parseExchangeRates,
  sumCollectedByCurrency,
  type UserProfile,
  type WorkerCommission,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import {
  database,
  type AppointmentModel,
  type AppointmentServiceModel,
  type BusinessConfigModel,
  type PaymentModel,
  type WorkerModel,
  type WorkerServiceCommissionModel,
} from '../database';
import { requireBusinessBaseCurrency } from '../services/serviceRepository';
import { getSupabaseClient } from '../lib/supabase';

/** Comisión de un trabajador del período, con su nombre para la UI. */
export type WorkerCommissionView = WorkerCommission & {
  worker_name: string;
};

/** Resumen del dashboard del período con los nombres de trabajadores resueltos. */
export type CommissionPeriodView = Omit<DashboardSummary, 'per_worker'> & {
  base_currency: string;
  /** Tasas del dueño para mostrar el total aproximado en la base (F9). */
  exchange_rates: ExchangeRates | null;
  per_worker: WorkerCommissionView[];
};

/** Tasas del dueño desde la base local (F9). Null si no hay o business_config no llegó. */
/** Peso de cada servicio del turno en el reparto de lo cobrado (precio snapshot comparable). */
function serviceWeights(
  rows: AppointmentServiceModel[],
  rates: ExchangeRates | null,
  baseCurrency: string
): CommissionableAppointment['services'] {
  const weights = comparablePriceWeights(
    rows.map((row) => ({ amount: row.priceAmount ?? 0, currency: row.priceCurrency ?? baseCurrency })),
    rates,
    baseCurrency
  );
  return rows.map((row, i) => ({ service_id: row.serviceId, price_weight: weights[i] ?? 0 }));
}

async function readExchangeRates(profile: UserProfile): Promise<ExchangeRates | null> {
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

function assertCanView(profile: UserProfile): void {
  if (!canViewCommissions(profile) || !canViewDashboard(profile)) {
    throw new Error('Solo la cuenta owner puede ver las comisiones.');
  }
}

/**
 * Activa o desactiva el sistema de comisiones del negocio. business_config no es
 * mutable por el push genérico, así que el cambio va por la RPC dedicada
 * set_commissions_enabled (owner-only, SECURITY DEFINER), con update local
 * optimista. El pull confirma el valor autoritativo. Requiere conexión.
 */
export async function setCommissionsEnabled(
  profile: UserProfile,
  enabled: boolean
): Promise<void> {
  assertCanView(profile);

  const { error } = await getSupabaseClient().rpc('set_commissions_enabled', {
    p_enabled: enabled,
  });

  if (error) {
    throw new Error(`No se pudo guardar la configuración de comisiones: ${error.message}`);
  }

  const business = await database
    .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
    .find(profile.business_id);

  await database.write(async () =>
    business.update((record) => {
      record._setRaw('commissions_enabled', enabled);
      record._setRaw('updated_at', Date.now());
    })
  );
}

/**
 * Calcula las comisiones del período para el owner. Un período es un rango de
 * fechas ISO "YYYY-MM-DD" inclusivo. Solo cuentan los turnos finalizados (done)
 * con trabajador asignado. Para cada turno se arma un CommissionableAppointment:
 * lo cobrado por moneda real (sumCollectedByCurrency, F9: sin convertir) y los
 * servicios (filas activas de la tabla puente). El cálculo de la
 * comisión por trabajador y la agregación del dashboard viven en @turnos/core.
 *
 * Lectura puntual (no reactiva): cruza turnos + cobros + tabla puente y filtra
 * por rango, fuera del alcance de una query observable simple.
 */
export async function getCommissionsForPeriod(
  profile: UserProfile,
  startIso: string,
  endIso: string
): Promise<CommissionPeriodView> {
  assertCanView(profile);

  const baseCurrency = await requireBusinessBaseCurrency(profile);
  const exchangeRates = await readExchangeRates(profile);

  const [appointments, workers, overrides] = await Promise.all([
    database
      .get<AppointmentModel>(TABLES.APPOINTMENTS)
      .query(
        Q.where('business_id', profile.business_id),
        Q.where('is_deleted', false),
        Q.where('status', 'done'),
        Q.where('date', Q.gte(startIso)),
        Q.where('date', Q.lte(endIso))
      )
      .fetch(),
    database
      .get<WorkerModel>(TABLES.WORKERS)
      .query(Q.where('business_id', profile.business_id), Q.where('is_deleted', false))
      .fetch(),
    database
      .get<WorkerServiceCommissionModel>(TABLES.WORKER_SERVICE_COMMISSIONS)
      .query(Q.where('business_id', profile.business_id), Q.where('is_deleted', false))
      .fetch(),
  ]);

  const assigned = appointments.filter((a) => a.workerId);
  const appointmentIds = assigned.map((a) => a.id);

  const [payments, bridges] = await Promise.all([
    appointmentIds.length > 0
      ? database
          .get<PaymentModel>(TABLES.PAYMENTS)
          .query(
            Q.where('business_id', profile.business_id),
            Q.where('is_deleted', false),
            Q.where('appointment_id', Q.oneOf(appointmentIds))
          )
          .fetch()
      : Promise.resolve([] as PaymentModel[]),
    appointmentIds.length > 0
      ? database
          .get<AppointmentServiceModel>(TABLES.APPOINTMENT_SERVICES)
          .query(
            Q.where('business_id', profile.business_id),
            Q.where('is_deleted', false),
            Q.where('appointment_id', Q.oneOf(appointmentIds))
          )
          .fetch()
      : Promise.resolve([] as AppointmentServiceModel[]),
  ]);

  const paymentsByAppointment = new Map<string, PaymentModel[]>();
  for (const payment of payments) {
    const list = paymentsByAppointment.get(payment.appointmentId) ?? [];
    list.push(payment);
    paymentsByAppointment.set(payment.appointmentId, list);
  }

  const servicesByAppointment = new Map<string, AppointmentServiceModel[]>();
  for (const bridge of bridges) {
    const list = servicesByAppointment.get(bridge.appointmentId) ?? [];
    list.push(bridge);
    servicesByAppointment.set(bridge.appointmentId, list);
  }

  const commissionablesByWorker = new Map<string, CommissionableAppointment[]>();
  for (const appointment of assigned) {
    const workerId = appointment.workerId as string;
    const appointmentPayments = paymentsByAppointment.get(appointment.id) ?? [];
    const collected = sumCollectedByCurrency(
      appointmentPayments.map((p) => ({
        amount: p.amount,
        currency: p.currency,
        is_deleted: p.isDeleted,
      }))
    );

    const entry: CommissionableAppointment = {
      appointment_id: appointment.id,
      collected,
      // El precio snapshot pondera el reparto de lo cobrado entre servicios, que es lo que
      // permite aplicar un porcentaje distinto por servicio. Con precios en monedas distintas,
      // los pesos se llevan a la moneda base.
      services: serviceWeights(servicesByAppointment.get(appointment.id) ?? [], exchangeRates, baseCurrency),
    };

    const list = commissionablesByWorker.get(workerId) ?? [];
    list.push(entry);
    commissionablesByWorker.set(workerId, list);
  }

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

  const perWorker: WorkerCommissionView[] = [];
  for (const worker of workers) {
    const commissionables = commissionablesByWorker.get(worker.id);
    if (!commissionables || commissionables.length === 0) {
      continue;
    }
    const commission = calculateWorkerCommission(
      {
        worker_id: worker.id,
        default_rule: {
          commission_type: worker.commissionType,
          commission_value: worker.commissionValue,
          commission_currency: worker.commissionCurrency,
        },
        overrides: overridesByWorker.get(worker.id) ?? {},
      },
      commissionables,
      baseCurrency
    );
    perWorker.push({ ...commission, worker_name: worker.name });
  }

  const summary = buildDashboardSummary(perWorker);

  return {
    completed_appointments: summary.completed_appointments,
    total_collected: summary.total_collected,
    total_commissions: summary.total_commissions,
    net: summary.net,
    base_currency: baseCurrency,
    exchange_rates: exchangeRates,
    per_worker: perWorker,
  };
}

/** Reexport de la guarda de dominio para consumo directo desde la UI. */
export { areCommissionsEnabled };

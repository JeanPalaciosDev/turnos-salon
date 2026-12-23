import { Q } from '@nozbe/watermelondb';
import {
  areCommissionsEnabled,
  buildDashboardSummary,
  calculateWorkerCommission,
  canViewCommissions,
  canViewDashboard,
  type CommissionableAppointment,
  type DashboardSummary,
  type ExchangeRates,
  splitByWorker,
  type UserProfile,
  type WorkerCommission,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { database, type AppointmentModel, type BusinessConfigModel } from '../database';
import { requireBusinessBaseCurrency } from '../services/serviceRepository';
import { getSupabaseClient } from '../lib/supabase';
import {
  loadLinesAndPayments,
  loadWorkersWithCommission,
  readExchangeRates,
} from './commissionInputs';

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
 * fechas ISO "YYYY-MM-DD" inclusivo. Solo cuentan los turnos finalizados (done).
 * splitByWorker reparte cada turno entre quienes participaron: sus servicios y lo
 * cobrado de ellos por moneda real (F9: sin convertir), igual que el cierre del día.
 * El cálculo de la comisión y la agregación del dashboard viven en @turnos/core.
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

  const [appointments, { workers, configFor }] = await Promise.all([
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
    loadWorkersWithCommission(profile),
  ]);

  const withLines = await loadLinesAndPayments(profile, appointments, exchangeRates, baseCurrency);
  const commissionablesByWorker = new Map<string, CommissionableAppointment[]>();
  for (const { worker_id, share } of withLines.flatMap(splitByWorker)) {
    commissionablesByWorker.set(worker_id, [
      ...(commissionablesByWorker.get(worker_id) ?? []),
      share,
    ]);
  }

  const perWorker: WorkerCommissionView[] = [];
  for (const worker of workers) {
    const commissionables = commissionablesByWorker.get(worker.id);
    if (!commissionables || commissionables.length === 0) {
      continue;
    }
    const commission = calculateWorkerCommission(configFor(worker), commissionables, baseCurrency);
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

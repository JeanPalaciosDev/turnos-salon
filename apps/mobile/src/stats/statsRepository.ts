import { Q } from '@nozbe/watermelondb';
import {
  appointmentStats,
  type AppointmentStats,
  canViewDashboard,
  closingStats,
  type ClosingStats,
  parseExchangeRates,
  sumCollectedByCurrency,
  type UserProfile,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import {
  loadPaymentsAndServices,
  readExchangeRates,
  serviceWeights,
} from '../commissions/commissionInputs';
import {
  database,
  type AppointmentModel,
  type ClientModel,
  type DayClosingLineModel,
  type DayClosingModel,
  type ServiceModel,
  type WorkerModel,
} from '../database';
import { requireBusinessBaseCurrency } from '../services/serviceRepository';

/**
 * Estadísticas del dueño (spec cierre-del-dia, fase 3). Lectura puntual de la base local: cierres
 * del período y del anterior (R9) y turnos y cobros del período (R10). El cálculo vive en
 * @turnos/core.
 */

export type Period = { start: string; end: string };

export type StatsView = {
  base_currency: string;
  closings: ClosingStats;
  previous: ClosingStats;
  appointments: AppointmentStats;
  workerNames: Record<string, string>;
  clients: Record<string, { name: string; phone?: string }>;
  serviceNames: Record<string, string>;
};

function byBusiness(profile: UserProfile) {
  return [Q.where('business_id', profile.business_id), Q.where('is_deleted', false)];
}

async function loadClosingStats(profile: UserProfile, period: Period, base: string): Promise<ClosingStats> {
  const closings = await database
    .get<DayClosingModel>(TABLES.DAY_CLOSINGS)
    .query(...byBusiness(profile), Q.where('closing_date', Q.gte(period.start)), Q.where('closing_date', Q.lte(period.end)))
    .fetch();
  const lines =
    closings.length > 0
      ? await database
          .get<DayClosingLineModel>(TABLES.DAY_CLOSING_LINES)
          .query(...byBusiness(profile), Q.where('closing_id', Q.oneOf(closings.map((c) => c.id))))
          .fetch()
      : [];

  return closingStats(
    closings.map((closing) => ({
      closing_date: closing.closingDate,
      base_currency: closing.baseCurrency,
      exchange_rates: parseExchangeRates(closing.exchangeRatesRaw),
      collected: closing.collected,
      lines: lines
        .filter((line) => line.closingId === closing.id)
        .map((line) => ({
          worker_id: line.workerId,
          worked: line.worked,
          collected: line.collected,
          commission_calculated: line.commissionCalculated,
          commission_final: line.commissionFinal,
          commission_currency: line.commissionCurrency,
          salary: line.salary,
          salary_currency: line.salaryCurrency,
        })),
    })),
    base
  );
}

/**
 * Última visita Finalizada de cada cliente. Los que ya tienen un turno agendado desde hoy no
 * cuentan como "no vuelven".
 */
async function lastVisits(profile: UserProfile, today: string): Promise<Record<string, string>> {
  const [done, upcoming] = await Promise.all([
    database.get<AppointmentModel>(TABLES.APPOINTMENTS).query(...byBusiness(profile), Q.where('status', 'done')).fetch(),
    database
      .get<AppointmentModel>(TABLES.APPOINTMENTS)
      .query(...byBusiness(profile), Q.where('date', Q.gte(today)), Q.where('status', Q.notEq('cancelled')))
      .fetch(),
  ]);
  const booked = new Set(upcoming.map((a) => a.clientId));
  const last: Record<string, string> = {};
  for (const appointment of done) {
    if (booked.has(appointment.clientId)) continue;
    const current = last[appointment.clientId];
    if (!current || appointment.date > current) last[appointment.clientId] = appointment.date;
  }
  return last;
}

export async function loadStats(
  profile: UserProfile,
  options: { period: Period; previous: Period; today: string; inactiveDays: number }
): Promise<StatsView> {
  if (!canViewDashboard(profile)) {
    throw new Error('Solo la cuenta owner puede ver las estadísticas.');
  }
  const base = await requireBusinessBaseCurrency(profile);
  const rates = await readExchangeRates(profile);

  const [current, previous, appointments, lastVisitByClient, workers, clients, services] = await Promise.all([
    loadClosingStats(profile, options.period, base),
    loadClosingStats(profile, options.previous, base),
    database
      .get<AppointmentModel>(TABLES.APPOINTMENTS)
      .query(...byBusiness(profile), Q.where('date', Q.gte(options.period.start)), Q.where('date', Q.lte(options.period.end)))
      .fetch(),
    lastVisits(profile, options.today),
    database.get<WorkerModel>(TABLES.WORKERS).query(Q.where('business_id', profile.business_id)).fetch(),
    database.get<ClientModel>(TABLES.CLIENTS).query(...byBusiness(profile)).fetch(),
    database.get<ServiceModel>(TABLES.SERVICES).query(Q.where('business_id', profile.business_id)).fetch(),
  ]);

  const { paymentsByAppointment, servicesByAppointment } = await loadPaymentsAndServices(
    profile,
    appointments.filter((a) => a.status === 'done').map((a) => a.id)
  );
  const activeClients = new Set(clients.map((c) => c.id));

  return {
    base_currency: base,
    closings: current,
    previous,
    appointments: appointmentStats({
      appointments: appointments.map((appointment) => ({
        date: appointment.date,
        start_time: appointment.startTime,
        status: appointment.status,
        client_id: appointment.clientId,
        services: serviceWeights(servicesByAppointment.get(appointment.id) ?? [], rates, base),
        collected: sumCollectedByCurrency(
          (paymentsByAppointment.get(appointment.id) ?? []).map((p) => ({ amount: p.amount, currency: p.currency }))
        ),
      })),
      // Un cliente borrado no se ofrece para volver a contactar.
      lastVisitByClient: Object.fromEntries(
        Object.entries(lastVisitByClient).filter(([id]) => activeClients.has(id))
      ),
      today: options.today,
      inactiveDays: options.inactiveDays,
      baseCurrency: base,
      rates,
    }),
    workerNames: Object.fromEntries(workers.map((w) => [w.id, w.name])),
    clients: Object.fromEntries(clients.map((c) => [c.id, { name: c.name, phone: c.phone }])),
    serviceNames: Object.fromEntries(services.map((s) => [s.id, s.name])),
  };
}

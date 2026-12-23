import { Q } from '@nozbe/watermelondb';
import {
  allocateCollected,
  appointmentStats,
  type AppointmentStats,
  canViewDashboard,
  type ClosingForStats,
  closingStats,
  type ClosingStats,
  parseExchangeRates,
  statsCurrencies,
  sumCollectedByCurrency,
  type UserProfile,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import {
  loadLinesAndPayments,
  readExchangeRates,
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
 * del período y del anterior (R9) y turnos y cobros del período (R10). `loadStats` lee una vez y
 * `statsFor` calcula (en @turnos/core) en la base o solo con una moneda, según el chip elegido.
 */

export type Period = { start: string; end: string };

type AppointmentInput = Omit<Parameters<typeof appointmentStats>[0], 'onlyCurrency'>;

export type StatsData = {
  base_currency: string;
  /** Monedas del mes, la base primero: las opciones de los chips. */
  currencies: string[];
  current: ClosingForStats[];
  previous: ClosingForStats[];
  appointments: AppointmentInput;
  workerNames: Record<string, string>;
  clients: Record<string, { name: string; phone?: string }>;
  serviceNames: Record<string, string>;
};

export type StatsView = {
  closings: ClosingStats;
  previous: ClosingStats;
  appointments: AppointmentStats;
};

/** Las cifras en la moneda base o, con `onlyCurrency`, solo con lo movido en esa moneda. */
export function statsFor(data: StatsData, onlyCurrency?: string): StatsView {
  return {
    closings: closingStats(data.current, data.base_currency, onlyCurrency),
    previous: closingStats(data.previous, data.base_currency, onlyCurrency),
    appointments: appointmentStats({ ...data.appointments, onlyCurrency }),
  };
}

function byBusiness(profile: UserProfile) {
  return [Q.where('business_id', profile.business_id), Q.where('is_deleted', false)];
}

async function loadClosings(profile: UserProfile, period: Period): Promise<ClosingForStats[]> {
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

  return closings.map((closing) => ({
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
        commission_paid: line.commissionPaid,
        salary_paid: line.salaryPaid,
      })),
  }));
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
): Promise<StatsData> {
  if (!canViewDashboard(profile)) {
    throw new Error('Solo la cuenta owner puede ver las estadísticas.');
  }
  const base = await requireBusinessBaseCurrency(profile);
  const rates = await readExchangeRates(profile);

  const [current, previous, appointments, lastVisitByClient, workers, clients, services] = await Promise.all([
    loadClosings(profile, options.period),
    loadClosings(profile, options.previous),
    database
      .get<AppointmentModel>(TABLES.APPOINTMENTS)
      .query(...byBusiness(profile), Q.where('date', Q.gte(options.period.start)), Q.where('date', Q.lte(options.period.end)))
      .fetch(),
    lastVisits(profile, options.today),
    database.get<WorkerModel>(TABLES.WORKERS).query(Q.where('business_id', profile.business_id)).fetch(),
    database.get<ClientModel>(TABLES.CLIENTS).query(...byBusiness(profile)).fetch(),
    database.get<ServiceModel>(TABLES.SERVICES).query(Q.where('business_id', profile.business_id)).fetch(),
  ]);

  // Lo cobrado solo cuenta en los Finalizados.
  const done = await loadLinesAndPayments(
    profile,
    appointments.filter((a) => a.status === 'done'),
    rates,
    base
  );
  const doneById = new Map(done.map((a) => [a.appointment_id, a]));
  const activeClients = new Set(clients.map((c) => c.id));
  const appointmentInputs = appointments.map((appointment) => {
    const { lines, payments } = doneById.get(appointment.id) ?? { lines: [], payments: [] };
    const collected = allocateCollected(lines, payments);
    return {
      date: appointment.date,
      start_time: appointment.startTime,
      status: appointment.status,
      client_id: appointment.clientId,
      services: lines.map((line, i) => ({
        service_id: line.service_id,
        collected: collected[i] ?? {},
      })),
      collected: sumCollectedByCurrency(payments),
    };
  });

  return {
    base_currency: base,
    currencies: statsCurrencies(current, appointmentInputs, base),
    current,
    previous,
    appointments: {
      appointments: appointmentInputs,
      // Un cliente borrado no se ofrece para volver a contactar.
      lastVisitByClient: Object.fromEntries(
        Object.entries(lastVisitByClient).filter(([id]) => activeClients.has(id))
      ),
      today: options.today,
      inactiveDays: options.inactiveDays,
      baseCurrency: base,
      rates,
    },
    workerNames: Object.fromEntries(workers.map((w) => [w.id, w.name])),
    clients: Object.fromEntries(clients.map((c) => [c.id, { name: c.name, phone: c.phone }])),
    serviceNames: Object.fromEntries(services.map((s) => [s.id, s.name])),
  };
}

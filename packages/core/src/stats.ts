/**
 * Estadísticas del dueño (spec cierre-del-dia, fase 3). Funciones puras.
 *
 * - R9 sale de los días cerrados: cada cierre se convierte a la base con SUS tasas congeladas, así
 *   las cifras de un mes no cambian si después cambian las tasas. Un día que no se puede convertir
 *   (falta una tasa o se cerró con otra moneda base) no se suma y se informa en `skipped_days`.
 * - R10 sale de los turnos y cobros del período, con las tasas actuales (no hay otras).
 * - Con `onlyCurrency` (chip "Solo USD") todo se calcula con lo que se movió en esa moneda, sin
 *   convertir: no hay días ni cobros que se salteen por falta de tasa.
 */
import { apportionAmount } from './commissions';
import { convertToBase, currenciesOf, type CurrencyAmounts, type ExchangeRates } from './currency';
import { WEEKDAY_ORDER, weekdayOf } from './dayClosing';
import type { AppointmentStatus } from './types';

// ---------------------------------------------------------------- R9: cierres

export type ClosingLineForStats = {
  worker_id: string;
  worked: boolean;
  /** Cobrado en sus turnos, por moneda. */
  collected: CurrencyAmounts;
  commission_calculated: CurrencyAmounts;
  commission_paid: CurrencyAmounts;
  salary_paid: CurrencyAmounts;
};

export type ClosingForStats = {
  closing_date: string;
  base_currency: string;
  /** Tasas congeladas del cierre. */
  exchange_rates: ExchangeRates | null;
  collected: CurrencyAmounts;
  lines: ClosingLineForStats[];
};

export type WeekdayAmount = { weekday: number; average: number };

export type WorkerClosingStats = {
  worker_id: string;
  days_worked: number;
  /** Salario + comisión final, en la base. Es lo que cuesta. */
  income: number;
  average_income: number;
  /** Cobrado en sus turnos, en la base. Es lo que genera. */
  generated: number;
  /** Días en que la comisión final difiere de la calculada. */
  adjustments: number;
  /** Suma de (final − calculada): positivo si se le pagó más que las reglas. */
  adjustment_total: number;
};

export type ClosingStats = {
  base_currency: string;
  /** Moneda de las cifras: la base, o la de `onlyCurrency`. */
  currency: string;
  /** Días cerrados que entran en las cifras. */
  days: number;
  /** Días cerrados que no se pudieron convertir a la base actual. */
  skipped_days: number;
  collected: number;
  commissions: number;
  salaries: number;
  net: number;
  average_net: number | null;
  best_weekday: WeekdayAmount | null;
  worst_weekday: WeekdayAmount | null;
  /** (salarios + comisiones) / cobrado, entre 0 y 1 o más. Null si no se cobró nada. */
  staff_cost_ratio: number | null;
  per_worker: WorkerClosingStats[];
};

/** Convierte con las tasas del cierre; null si algo no se puede convertir. */
function toBase(amounts: CurrencyAmounts, rates: ExchangeRates | null, base: string): number | null {
  const conversion = convertToBase(amounts, rates, base);
  return conversion.missing.length > 0 || conversion.staleRates ? null : conversion.total;
}

function weekdayExtremes(byWeekday: Map<number, number[]>): {
  best: WeekdayAmount | null;
  worst: WeekdayAmount | null;
} {
  let best: WeekdayAmount | null = null;
  let worst: WeekdayAmount | null = null;
  for (const weekday of WEEKDAY_ORDER) {
    const values = byWeekday.get(weekday);
    if (!values || values.length === 0) continue;
    const average = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
    if (!best || average > best.average) best = { weekday, average };
    if (!worst || average < worst.average) worst = { weekday, average };
  }
  return { best, worst };
}

/**
 * Estadísticas de los días cerrados de un período (R9), en la moneda base actual o, con
 * `onlyCurrency`, solo con lo movido en esa moneda. Las líneas sin "Trabajó hoy" no suman costo
 * ni días trabajados.
 */
export function closingStats(
  closings: ClosingForStats[],
  baseCurrency: string,
  onlyCurrency?: string
): ClosingStats {
  const base = baseCurrency.trim().toUpperCase();
  const only = onlyCurrency?.trim().toUpperCase() || null;
  let skipped = 0;
  let collected = 0;
  let commissions = 0;
  let salaries = 0;
  const netByWeekday = new Map<number, number[]>();
  const workers = new Map<string, WorkerClosingStats>();
  let days = 0;

  for (const closing of closings) {
    const rates = closing.exchange_rates;
    const convert = (amounts: CurrencyAmounts): number | null => {
      if (only) return amounts[only] ?? 0;
      return closing.base_currency.trim().toUpperCase() === base ? toBase(amounts, rates, base) : null;
    };

    const dayCollected = convert(closing.collected);
    const lines = closing.lines.filter((line) => line.worked).map((line) => ({
      line,
      commission: convert(line.commission_paid),
      calculated: convert(line.commission_calculated),
      salary: convert(line.salary_paid),
      generated: convert(line.collected),
    }));
    if (
      dayCollected === null ||
      lines.some((l) => l.commission === null || l.calculated === null || l.salary === null || l.generated === null)
    ) {
      skipped += 1;
      continue;
    }

    days += 1;
    let dayCost = 0;
    for (const { line, commission, calculated, salary, generated } of lines) {
      const c = commission ?? 0;
      const s = salary ?? 0;
      commissions += c;
      salaries += s;
      dayCost += c + s;
      const stats = workers.get(line.worker_id) ?? {
        worker_id: line.worker_id,
        days_worked: 0,
        income: 0,
        average_income: 0,
        generated: 0,
        adjustments: 0,
        adjustment_total: 0,
      };
      stats.days_worked += 1;
      stats.income += c + s;
      stats.generated += generated ?? 0;
      if (c !== (calculated ?? 0)) {
        stats.adjustments += 1;
        stats.adjustment_total += c - (calculated ?? 0);
      }
      workers.set(line.worker_id, stats);
    }
    collected += dayCollected;
    const weekday = weekdayOf(closing.closing_date);
    netByWeekday.set(weekday, [...(netByWeekday.get(weekday) ?? []), dayCollected - dayCost]);
  }

  const net = collected - commissions - salaries;
  const { best, worst } = weekdayExtremes(netByWeekday);
  return {
    base_currency: base,
    currency: only ?? base,
    days,
    skipped_days: skipped,
    collected,
    commissions,
    salaries,
    net,
    average_net: days > 0 ? Math.round(net / days) : null,
    best_weekday: best,
    worst_weekday: worst,
    staff_cost_ratio: collected > 0 ? (commissions + salaries) / collected : null,
    per_worker: [...workers.values()]
      .map((w) => ({ ...w, average_income: Math.round(w.income / w.days_worked) }))
      .sort((a, b) => b.income - a.income),
  };
}

/**
 * Cambio relativo del neto promedio frente al período anterior: 0.1 = 10 % más. Null si alguno no
 * tiene días o el anterior es 0 (no hay base para comparar).
 */
export function averageNetChange(current: ClosingStats, previous: ClosingStats): number | null {
  if (current.average_net === null || previous.average_net === null || previous.average_net === 0) {
    return null;
  }
  return (current.average_net - previous.average_net) / Math.abs(previous.average_net);
}

// ---------------------------------------------------------------- R10: turnos y cobros

export type AppointmentForStats = {
  date: string;
  /** "HH:MM". */
  start_time: string;
  status: AppointmentStatus;
  client_id: string;
  /** Servicios con su peso de precio (reparte lo cobrado entre ellos). */
  services: { service_id: string; price_weight: number }[];
  /** Cobros activos del turno, por moneda. */
  collected: CurrencyAmounts;
};

export type RankedItem = { id: string; count: number; total: number };

export type AppointmentStats = {
  /** Clientes por lo cobrado en el período (base, tasas actuales), mayor primero. */
  top_clients: RankedItem[];
  /** Clientes cuya última visita Finalizada es anterior a `today − inactiveDays`, más antiguos al final. */
  lapsed_clients: { id: string; last_visit: string; days_since: number }[];
  /** Servicios por cantidad de veces hechos. */
  top_services_by_count: RankedItem[];
  /** Servicios por lo cobrado (repartido por precio entre los servicios del turno). */
  top_services_by_revenue: RankedItem[];
  /** Turnos (sin Cancelados) por hora de inicio, mayor primero. */
  peak_hours: { hour: number; count: number }[];
  /** Por día de la semana: total de turnos y proporción de Ausentes y Cancelados. */
  no_show_by_weekday: { weekday: number; total: number; no_show_rate: number; cancelled_rate: number }[];
  /** Monedas de cobros que no se pudieron convertir (sin tasa): no suman en los rankings. */
  unconverted_currencies: string[];
};

/**
 * Monedas del período para los chips "Total en {base}" / "Solo {moneda}": las de los cierres
 * (cobros y pagos) y las de los cobros de turnos Finalizados. La base primero.
 */
export function statsCurrencies(
  closings: ClosingForStats[],
  appointments: AppointmentForStats[],
  baseCurrency: string
): string[] {
  return currenciesOf(
    [
      ...closings.flatMap((closing) => [
        closing.collected,
        ...closing.lines.flatMap((line) => [line.commission_paid, line.salary_paid]),
      ]),
      ...appointments.filter((a) => a.status === 'done').map((a) => a.collected),
    ],
    baseCurrency
  );
}

function daysBetween(fromIso: string, toIso: string): number {
  const toUtc = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  };
  return Math.round((toUtc(toIso) - toUtc(fromIso)) / 86_400_000);
}

function rank(map: Map<string, RankedItem>, by: 'count' | 'total', limit: number): RankedItem[] {
  return [...map.values()]
    .filter((item) => item[by] > 0)
    .sort((a, b) => b[by] - a[by] || a.id.localeCompare(b.id))
    .slice(0, limit);
}

function bump(map: Map<string, RankedItem>, id: string, count: number, total: number): void {
  const item = map.get(id) ?? { id, count: 0, total: 0 };
  item.count += count;
  item.total += total;
  map.set(id, item);
}

/**
 * Estadísticas de turnos y cobros (R10). `appointments` son los del período; `lastVisitByClient`,
 * la última visita Finalizada de cada cliente en toda la historia (para "no vuelven").
 */
export function appointmentStats(input: {
  appointments: AppointmentForStats[];
  lastVisitByClient: Record<string, string>;
  today: string;
  inactiveDays: number;
  baseCurrency: string;
  rates: ExchangeRates | null;
  /** Solo lo cobrado en esta moneda, sin convertir (chip "Solo USD"). */
  onlyCurrency?: string;
  limit?: number;
}): AppointmentStats {
  const limit = input.limit ?? 5;
  const base = input.baseCurrency.trim().toUpperCase();
  const only = input.onlyCurrency?.trim().toUpperCase() || null;
  const missing = new Set<string>();
  const clients = new Map<string, RankedItem>();
  const servicesByCount = new Map<string, RankedItem>();
  const servicesByRevenue = new Map<string, RankedItem>();
  const hours = new Map<number, number>();
  const weekdays = new Map<number, { total: number; no_show: number; cancelled: number }>();
  const collectedInBase = (amounts: CurrencyAmounts) => {
    const conversion = convertToBase(amounts, input.rates, base);
    for (const currency of conversion.missing) missing.add(currency);
    return conversion.total;
  };

  for (const appointment of input.appointments) {
    const weekday = weekdayOf(appointment.date);
    const day = weekdays.get(weekday) ?? { total: 0, no_show: 0, cancelled: 0 };
    day.total += 1;
    if (appointment.status === 'no_show') day.no_show += 1;
    if (appointment.status === 'cancelled') day.cancelled += 1;
    weekdays.set(weekday, day);

    if (appointment.status !== 'cancelled') {
      const hour = Number.parseInt(appointment.start_time.slice(0, 2), 10);
      if (Number.isFinite(hour)) hours.set(hour, (hours.get(hour) ?? 0) + 1);
    }
    if (appointment.status !== 'done') continue;

    const total = only ? (appointment.collected[only] ?? 0) : collectedInBase(appointment.collected);
    bump(clients, appointment.client_id, 1, total);

    const shares = apportionAmount(
      total,
      appointment.services.map((s) => s.price_weight)
    );
    appointment.services.forEach((service, i) => {
      bump(servicesByCount, service.service_id, 1, 0);
      bump(servicesByRevenue, service.service_id, 0, shares[i] ?? 0);
    });
  }

  const lapsed = Object.entries(input.lastVisitByClient)
    .map(([id, last_visit]) => ({ id, last_visit, days_since: daysBetween(last_visit, input.today) }))
    .filter((client) => client.days_since > input.inactiveDays)
    .sort((a, b) => a.days_since - b.days_since || a.id.localeCompare(b.id));

  return {
    top_clients: rank(clients, 'total', limit),
    lapsed_clients: lapsed,
    top_services_by_count: rank(servicesByCount, 'count', limit),
    top_services_by_revenue: rank(servicesByRevenue, 'total', limit),
    peak_hours: [...hours.entries()]
      .map(([hour, count]) => ({ hour, count }))
      .sort((a, b) => b.count - a.count || a.hour - b.hour)
      .slice(0, 3),
    no_show_by_weekday: WEEKDAY_ORDER.flatMap((weekday) => {
      const day = weekdays.get(weekday);
      return day
        ? [{ weekday, total: day.total, no_show_rate: day.no_show / day.total, cancelled_rate: day.cancelled / day.total }]
        : [];
    }),
    unconverted_currencies: [...missing].sort(),
  };
}

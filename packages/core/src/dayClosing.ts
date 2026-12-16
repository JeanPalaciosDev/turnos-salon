/**
 * Cierre del día (spec .kiro/specs/cierre-del-dia, migración 00030). Funciones puras: el
 * repositorio de la app lee turnos, cobros, trabajadores y reglas, y estas funciones arman la
 * propuesta de cierre, el resumen y el texto para compartir.
 *
 * Cada monto conserva su moneda real (F9). La conversión a la base usa las tasas del día, que el
 * cierre congela: las estadísticas de un día cerrado no cambian si el dueño cambia las tasas.
 */
import {
  calculateWorkerCommission,
  type CommissionableServiceLine,
  type WorkerCommissionConfig,
} from './commissions';
import {
  addAmounts,
  convertToBase,
  type BaseConversion,
  type CurrencyAmounts,
  type ExchangeRates,
  subtractAmounts,
  sumCollectedByCurrency,
} from './currency';
import type { AppointmentStatus, PaymentMethod } from './types';

/**
 * Estados de fin de un turno: con todos los turnos del día en uno de estos, el día se puede
 * cerrar. Hoy coincide con SLOT_FREEING_STATUSES, pero significa otra cosa (aquel libera el
 * horario), así que se mantienen separadas.
 */
export const FINAL_STATUSES: readonly AppointmentStatus[] = ['done', 'no_show', 'cancelled'];

/** Cobro de un turno, tal como lo necesita el cierre. */
export type DayClosingPaymentInput = {
  amount: number;
  currency: string;
  method: PaymentMethod;
  is_deleted?: boolean;
};

/** Turno del día con sus cobros y servicios (filas activas de la tabla puente). */
export type DayClosingAppointmentInput = {
  appointment_id: string;
  /** Fecha del turno, `YYYY-MM-DD`. El cierre agrupa por esta fecha (D4). */
  date: string;
  status: AppointmentStatus;
  worker_id?: string;
  payments: DayClosingPaymentInput[];
  services: CommissionableServiceLine[];
};

/** Trabajador con su regla de comisión y su salario de referencia por día. */
export type DayClosingWorkerInput = {
  worker_id: string;
  name: string;
  is_active: boolean;
  /** Salario de referencia por día, entero en unidad mínima. */
  daily_salary?: number;
  /** Moneda del salario. Sin valor = la moneda base. */
  salary_currency?: string;
  commission: WorkerCommissionConfig;
};

export type DayClosingDraftInput = {
  date: string;
  base_currency: string;
  /** Tasas del dueño al momento de cerrar. Quedan congeladas en el cierre. */
  exchange_rates: ExchangeRates | null;
  /** Con las comisiones desactivadas, la comisión calculada y la final quedan en 0. */
  commissions_enabled: boolean;
  workers: DayClosingWorkerInput[];
  appointments: DayClosingAppointmentInput[];
};

/** Propuesta de la línea de un trabajador; el dueño la corrige antes de cerrar. */
export type DayClosingLineDraft = {
  worker_id: string;
  worker_name: string;
  /** "Trabajó hoy": activado por defecto. */
  worked: boolean;
  /** Turnos finalizados del trabajador ese día. */
  appointments_done: number;
  /** Cobrado en sus turnos finalizados, por moneda. */
  collected: CurrencyAmounts;
  /** Comisión según las reglas, por moneda. Se guarda como referencia. */
  commission_calculated: CurrencyAmounts;
  /** Comisión que cuenta, prellenada desde la calculada. */
  commission_final: number;
  commission_currency: string;
  /**
   * True si la calculada mezcla monedas y falta alguna tasa: la final queda en 0 en la base y la
   * UI pide revisarla.
   */
  commission_needs_review: boolean;
  salary: number;
  salary_currency: string;
};

/** Cobrado por método de pago y moneda: `{ cash: { CUP: 20000 } }`. */
export type CollectedByMethod = Partial<Record<PaymentMethod, CurrencyAmounts>>;

export type DayClosingDraft = {
  date: string;
  base_currency: string;
  exchange_rates: ExchangeRates | null;
  /** Cobrado del día en turnos finalizados, por moneda (incluye los sin asignar). */
  collected: CurrencyAmounts;
  collected_by_method: CollectedByMethod;
  /** Turnos del día que todavía no están en un estado de fin: bloquean el cierre. */
  pending_appointment_ids: string[];
  /** Una por trabajador, ordenadas por nombre. */
  lines: DayClosingLineDraft[];
};

/** Turnos que todavía no están en un estado de fin (Creado, Pendiente o En curso). */
export function pendingAppointmentsForDay<T extends { status: AppointmentStatus }>(
  appointments: T[]
): T[] {
  return appointments.filter((appointment) => !FINAL_STATUSES.includes(appointment.status));
}

function normalizeCurrency(currency: string | undefined, fallback: string): string {
  const value = currency?.trim().toUpperCase();
  return value ? value : fallback;
}

/**
 * Comisión final prellenada desde la calculada: una moneda se usa tal cual; varias se convierten a
 * la base con las tasas del día. Si falta una tasa (o son de otra base), 0 en la base y a revisar.
 */
function prefillCommission(
  calculated: CurrencyAmounts,
  rates: ExchangeRates | null,
  base: string
): Pick<DayClosingLineDraft, 'commission_final' | 'commission_currency' | 'commission_needs_review'> {
  const entries = Object.entries(calculated);
  if (entries.length === 0) {
    return { commission_final: 0, commission_currency: base, commission_needs_review: false };
  }
  if (entries.length === 1) {
    const [currency, amount] = entries[0];
    return { commission_final: amount, commission_currency: currency, commission_needs_review: false };
  }
  const conversion = convertToBase(calculated, rates, base);
  if (conversion.missing.length > 0 || conversion.staleRates) {
    return { commission_final: 0, commission_currency: base, commission_needs_review: true };
  }
  return { commission_final: conversion.total, commission_currency: base, commission_needs_review: false };
}

/**
 * Arma la propuesta de cierre de un día. Solo entran los turnos de esa fecha. Cobrado y comisión
 * salen de los turnos Finalizados: los Ausentes y Cancelados no suman. Aparecen todos los
 * trabajadores activos, atiendan clientes o no, y los inactivos que tienen algún turno ese día.
 */
export function buildDayClosingDraft(input: DayClosingDraftInput): DayClosingDraft {
  const base = input.base_currency.trim().toUpperCase();
  const ofDay = input.appointments.filter((appointment) => appointment.date === input.date);
  const done = ofDay.filter((appointment) => appointment.status === 'done');

  let collected: CurrencyAmounts = {};
  const collectedByMethod: CollectedByMethod = {};
  for (const appointment of done) {
    for (const payment of appointment.payments) {
      if (payment.is_deleted) continue;
      const amount = { [payment.currency.trim().toUpperCase()]: payment.amount };
      collected = addAmounts(collected, amount);
      collectedByMethod[payment.method] = addAmounts(collectedByMethod[payment.method] ?? {}, amount);
    }
  }

  const workersWithAppointments = new Set(ofDay.map((appointment) => appointment.worker_id));
  const lines = input.workers
    .filter((worker) => worker.is_active || workersWithAppointments.has(worker.worker_id))
    .map((worker): DayClosingLineDraft => {
      const own = done.filter((appointment) => appointment.worker_id === worker.worker_id);
      const commissionables = own.map((appointment) => ({
        appointment_id: appointment.appointment_id,
        collected: sumCollectedByCurrency(appointment.payments),
        services: appointment.services,
      }));
      const commission = calculateWorkerCommission(worker.commission, commissionables, base);
      const calculated = input.commissions_enabled ? commission.total_commission : {};
      return {
        worker_id: worker.worker_id,
        worker_name: worker.name,
        worked: true,
        appointments_done: own.length,
        collected: commission.total_collected,
        commission_calculated: calculated,
        ...prefillCommission(calculated, input.exchange_rates, base),
        salary: worker.daily_salary ?? 0,
        salary_currency:
          worker.daily_salary === undefined ? base : normalizeCurrency(worker.salary_currency, base),
      };
    })
    .sort((a, b) => a.worker_name.localeCompare(b.worker_name, 'es'));

  return {
    date: input.date,
    base_currency: base,
    exchange_rates: input.exchange_rates,
    collected,
    collected_by_method: collectedByMethod,
    pending_appointment_ids: pendingAppointmentsForDay(ofDay).map((a) => a.appointment_id),
    lines,
  };
}

/** Lo que el resumen necesita de una línea (draft o guardada). */
export type DayClosingLineAmounts = {
  worked: boolean;
  commission_final: number;
  commission_currency: string;
  salary: number;
  salary_currency: string;
};

export type DayClosingSummary = {
  collected: CurrencyAmounts;
  commissions: CurrencyAmounts;
  salaries: CurrencyAmounts;
  /** Cobrado − Comisiones − Salarios, por moneda. */
  net: CurrencyAmounts;
  /** Neto en la base con las tasas congeladas del cierre. */
  net_in_base: BaseConversion;
};

/**
 * Resumen de un cierre: Cobrado, Comisiones, Salarios y Neto por moneda, y el Neto en la base con
 * las tasas **congeladas** del cierre (no las actuales). Las líneas sin "Trabajó hoy" no suman.
 */
export function summarizeDayClosing(
  closing: { base_currency: string; exchange_rates: ExchangeRates | null; collected: CurrencyAmounts },
  lines: DayClosingLineAmounts[]
): DayClosingSummary {
  const worked = lines.filter((line) => line.worked);
  const commissions = worked.reduce<CurrencyAmounts>(
    (sum, line) => addAmounts(sum, { [line.commission_currency]: line.commission_final }),
    {}
  );
  const salaries = worked.reduce<CurrencyAmounts>(
    (sum, line) => addAmounts(sum, { [line.salary_currency]: line.salary }),
    {}
  );
  const net = subtractAmounts(subtractAmounts(closing.collected, commissions), salaries);
  return {
    collected: addAmounts({}, closing.collected),
    commissions,
    salaries,
    net,
    net_in_base: convertToBase(net, closing.exchange_rates, closing.base_currency),
  };
}

const ISO_CURRENCY = /^[A-Z]{3}$/;

function isAmount(value: number | undefined): boolean {
  return value != null && Number.isSafeInteger(value) && value >= 0;
}

/** Valida lo que el dueño edita en una línea. Devuelve los errores, vacío si está bien. */
export function validateDayClosingLine(line: {
  commission_final?: number;
  commission_currency?: string;
  salary?: number;
  salary_currency?: string;
}): string[] {
  const errors: string[] = [];
  if (!isAmount(line.commission_final)) {
    errors.push('La comisión debe ser un monto de 0 o mayor');
  }
  if (!ISO_CURRENCY.test(line.commission_currency?.trim().toUpperCase() ?? '')) {
    errors.push('La comisión necesita una moneda');
  }
  if (!isAmount(line.salary)) {
    errors.push('El salario debe ser un monto de 0 o mayor');
  }
  if (!ISO_CURRENCY.test(line.salary_currency?.trim().toUpperCase() ?? '')) {
    errors.push('El salario necesita una moneda');
  }
  return errors;
}

/** Formateador de dinero de la app (formatMoney): el dominio no conoce el formato visible. */
export type MoneyFormatter = (amount: number, currency: string) => string;

function amountsText(amounts: CurrencyAmounts, base: string, format: MoneyFormatter): string {
  const entries = Object.entries(amounts);
  if (entries.length === 0) return format(0, base);
  return entries.map(([currency, amount]) => format(amount, currency)).join(' + ');
}

/**
 * Texto del cierre para compartir por WhatsApp (R6): fecha, resumen y una línea por cada
 * trabajador que trabajó ese día. `dateLabel` lo arma la app (p. ej., "martes 10 de enero").
 */
export function dayClosingShareText(input: {
  dateLabel: string;
  base_currency: string;
  summary: DayClosingSummary;
  lines: (DayClosingLineAmounts & { worker_name: string; note?: string })[];
  format: MoneyFormatter;
}): string {
  const { summary, format } = input;
  const base = input.base_currency.trim().toUpperCase();
  const text = (amounts: CurrencyAmounts) => amountsText(amounts, base, format);
  const netConverted =
    Object.keys(summary.net).some((currency) => currency !== base) &&
    summary.net_in_base.missing.length === 0 &&
    !summary.net_in_base.staleRates
      ? ` (≈ ${format(summary.net_in_base.total, base)})`
      : '';

  const out = [
    `Cierre del día: ${input.dateLabel}`,
    '',
    `Cobrado: ${text(summary.collected)}`,
    `Comisiones: ${text(summary.commissions)}`,
    `Salarios: ${text(summary.salaries)}`,
    `Neto: ${text(summary.net)}${netConverted}`,
  ];

  const worked = input.lines.filter((line) => line.worked);
  if (worked.length > 0) {
    out.push('', 'Por trabajador:');
    for (const line of worked) {
      const note = line.note?.trim() ? ` (${line.note.trim()})` : '';
      out.push(
        `• ${line.worker_name}: comisión ${format(line.commission_final, line.commission_currency)}, ` +
          `salario ${format(line.salary, line.salary_currency)}${note}`
      );
    }
  }
  return out.join('\n');
}

/** Línea propia del trabajador, tal como la recibe ("Mis días"): sin lo cobrado ni las tasas. */
export type WorkerIncomeLine = DayClosingLineAmounts & { closing_date: string };

export type WorkerIncomeStats = {
  /** Días con "Trabajó hoy" en el período. */
  days_worked: number;
  total_commission: CurrencyAmounts;
  total_salary: CurrencyAmounts;
  /** Salario + comisión final, por moneda. */
  total_income: CurrencyAmounts;
  /** Ingreso por día trabajado, por moneda (redondeado a la unidad mínima). */
  average_income: CurrencyAmounts;
  /** Comisión por día trabajado, por moneda. */
  average_commission: CurrencyAmounts;
  /** Día de la semana con más ingreso promedio: 0 = domingo … 6 = sábado. Null sin días. */
  best_weekday: number | null;
};

/** Día de la semana de una fecha `YYYY-MM-DD` (0 = domingo), sin depender de la zona horaria. */
export function weekdayOf(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
}

function divideAmounts(amounts: CurrencyAmounts, divisor: number): CurrencyAmounts {
  const result: CurrencyAmounts = {};
  for (const [currency, amount] of Object.entries(amounts)) {
    result[currency] = Math.round(amount / divisor);
  }
  return result;
}

/** Orden de los días para desempatar y listar: lunes primero, domingo al final. */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * Promedios del trabajador en un período (R8). Los días sin "Trabajó hoy" no cuentan. Todo va por
 * moneda real: el trabajador no recibe las tasas (R7.3), así que no se convierte nada.
 *
 * Mejor día de la semana: el de mayor ingreso promedio en la moneda principal (la que aparece en
 * más días; si empatan, la primera por orden alfabético). Si dos días empatan, gana el que tiene
 * más días trabajados y después el primero de la semana (lunes antes que domingo).
 */
export function workerIncomeStats(lines: WorkerIncomeLine[]): WorkerIncomeStats {
  const worked = lines.filter((line) => line.worked);
  const incomeOf = (line: WorkerIncomeLine) =>
    addAmounts({ [line.commission_currency]: line.commission_final }, { [line.salary_currency]: line.salary });

  const total_commission = worked.reduce<CurrencyAmounts>(
    (sum, line) => addAmounts(sum, { [line.commission_currency]: line.commission_final }),
    {}
  );
  const total_salary = worked.reduce<CurrencyAmounts>(
    (sum, line) => addAmounts(sum, { [line.salary_currency]: line.salary }),
    {}
  );
  const total_income = addAmounts(total_commission, total_salary);
  const days = worked.length;

  const presence = new Map<string, number>();
  for (const line of worked) {
    for (const currency of Object.keys(incomeOf(line))) {
      presence.set(currency, (presence.get(currency) ?? 0) + 1);
    }
  }
  const main = [...presence.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];

  let best_weekday: number | null = null;
  if (days > 0) {
    const byWeekday = new Map<number, { total: number; days: number }>();
    for (const line of worked) {
      const weekday = weekdayOf(line.closing_date);
      const entry = byWeekday.get(weekday) ?? { total: 0, days: 0 };
      entry.total += main ? (incomeOf(line)[main] ?? 0) : 0;
      entry.days += 1;
      byWeekday.set(weekday, entry);
    }
    let bestScore = -Infinity;
    let bestDays = 0;
    for (const weekday of WEEKDAY_ORDER) {
      const entry = byWeekday.get(weekday);
      if (!entry) continue;
      const score = entry.total / entry.days;
      if (score > bestScore || (score === bestScore && entry.days > bestDays)) {
        best_weekday = weekday;
        bestScore = score;
        bestDays = entry.days;
      }
    }
  }

  return {
    days_worked: days,
    total_commission,
    total_salary,
    total_income,
    average_income: days > 0 ? divideAmounts(total_income, days) : {},
    average_commission: days > 0 ? divideAmounts(total_commission, days) : {},
    best_weekday,
  };
}

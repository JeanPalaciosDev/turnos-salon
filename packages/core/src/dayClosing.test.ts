import { describe, it, expect } from 'vitest';
import {
  buildDayClosingDraft,
  dayClosingShareText,
  FINAL_STATUSES,
  pendingAppointmentsForDay,
  summarizeDayClosing,
  validateDayClosingLine,
  weekdayOf,
  workerIncomeStats,
  type DayClosingAppointmentInput,
  type DayClosingDraftInput,
  type DayClosingWorkerInput,
  type WorkerIncomeLine,
} from './dayClosing';
import { canManageDayClosings, canViewOwnDayClosings } from './permissions';
import type { ExchangeRates } from './currency';
import type { AppointmentStatus, UserProfile } from './types';

const DAY = '2030-01-10';
/** 1 USD = 1000 CUP, en millonésimas. */
const RATES: ExchangeRates = { base: 'CUP', rates: { USD: 1_000_000_000 } };

function worker(
  id: string,
  name: string,
  extra: Partial<DayClosingWorkerInput> = {}
): DayClosingWorkerInput {
  return {
    worker_id: id,
    name,
    is_active: true,
    commission: {
      worker_id: id,
      default_rule: { commission_type: 'percentage', commission_value: 10 },
    },
    ...extra,
  };
}

function appointment(
  id: string,
  workerId: string | undefined,
  status: AppointmentStatus,
  payments: DayClosingAppointmentInput['payments'] = [],
  date = DAY
): DayClosingAppointmentInput {
  return {
    appointment_id: id,
    date,
    status,
    worker_id: workerId,
    payments,
    services: [{ service_id: 's1', price_weight: 1 }],
  };
}

const workers: DayClosingWorkerInput[] = [
  worker('w-ana', 'Ana', { daily_salary: 50000, salary_currency: 'CUP' }),
  worker('w-beto', 'Beto', { daily_salary: 2000, salary_currency: 'usd' }),
  // Recepción: no atiende clientes, igual aparece.
  worker('w-carla', 'Carla'),
  worker('w-dario', 'Darío', {
    is_active: false,
    commission: { worker_id: 'w-dario', default_rule: { commission_type: 'percentage', commission_value: 20 } },
  }),
  worker('w-elena', 'Elena', { is_active: false }),
];

const appointments: DayClosingAppointmentInput[] = [
  appointment('a1', 'w-ana', 'done', [
    { amount: 20000, currency: 'CUP', method: 'cash' },
    { amount: 1000, currency: 'USD', method: 'transfer' },
    { amount: 7777, currency: 'CUP', method: 'cash', is_deleted: true },
  ]),
  appointment('a2', 'w-ana', 'no_show', [{ amount: 5000, currency: 'CUP', method: 'cash' }]),
  appointment('a3', 'w-ana', 'cancelled', [{ amount: 4000, currency: 'CUP', method: 'cash' }]),
  appointment('a4', 'w-dario', 'done', [{ amount: 10000, currency: 'CUP', method: 'cash' }]),
  appointment('a5', 'w-ana', 'done', [{ amount: 99999, currency: 'CUP', method: 'cash' }], '2030-01-11'),
  appointment('a6', undefined, 'done', [{ amount: 3000, currency: 'CUP', method: 'cash' }]),
  appointment('a7', 'w-beto', 'pending'),
];

function draftInput(extra: Partial<DayClosingDraftInput> = {}): DayClosingDraftInput {
  return {
    date: DAY,
    base_currency: 'CUP',
    exchange_rates: RATES,
    commissions_enabled: true,
    workers,
    appointments,
    ...extra,
  };
}

function lineOf(input: DayClosingDraftInput, workerId: string) {
  const line = buildDayClosingDraft(input).lines.find((l) => l.worker_id === workerId);
  if (!line) throw new Error(`sin línea para ${workerId}`);
  return line;
}

describe('pendingAppointmentsForDay', () => {
  it('solo Creado, Pendiente y En curso quedan pendientes', () => {
    const statuses: AppointmentStatus[] = ['created', 'pending', 'in_progress', 'done', 'no_show', 'cancelled'];
    const pending = pendingAppointmentsForDay(statuses.map((status) => ({ status })));
    expect(pending.map((a) => a.status)).toEqual(['created', 'pending', 'in_progress']);
    expect([...FINAL_STATUSES].sort()).toEqual(['cancelled', 'done', 'no_show']);
  });
});

describe('buildDayClosingDraft', () => {
  it('incluye a los activos, con o sin turnos, y a los inactivos con turnos ese día', () => {
    const draft = buildDayClosingDraft(draftInput());
    expect(draft.lines.map((l) => l.worker_name)).toEqual(['Ana', 'Beto', 'Carla', 'Darío']);
  });

  it('"Trabajó hoy" viene activado', () => {
    expect(buildDayClosingDraft(draftInput()).lines.every((l) => l.worked)).toBe(true);
  });

  it('marca los turnos que no están en un estado de fin', () => {
    expect(buildDayClosingDraft(draftInput()).pending_appointment_ids).toEqual(['a7']);
  });

  it('cobrado del día: solo Finalizados de esa fecha, incluidos los sin asignar, por método', () => {
    const draft = buildDayClosingDraft(draftInput());
    expect(draft.collected).toEqual({ CUP: 33000, USD: 1000 });
    expect(draft.collected_by_method).toEqual({ cash: { CUP: 33000 }, transfer: { USD: 1000 } });
  });

  it('Ausentes y Cancelados no suman cobrado ni comisión; un turno de otro día no entra', () => {
    const ana = lineOf(draftInput(), 'w-ana');
    expect(ana.appointments_done).toBe(1);
    expect(ana.collected).toEqual({ CUP: 20000, USD: 1000 });
    expect(ana.commission_calculated).toEqual({ CUP: 2000, USD: 100 });
  });

  it('comisión final en una sola moneda: el mismo monto y moneda', () => {
    const dario = lineOf(draftInput(), 'w-dario');
    expect(dario.commission_final).toBe(2000);
    expect(dario.commission_currency).toBe('CUP');
    expect(dario.commission_needs_review).toBe(false);
  });

  it('comisión final en varias monedas: convertida a la base con las tasas del día', () => {
    const ana = lineOf(draftInput(), 'w-ana');
    expect(ana.commission_final).toBe(2000 + 100 * 1000);
    expect(ana.commission_currency).toBe('CUP');
    expect(ana.commission_needs_review).toBe(false);
  });

  it('comisión en varias monedas sin tasa: 0 en la base y a revisar', () => {
    const ana = lineOf(draftInput({ exchange_rates: null }), 'w-ana');
    expect(ana.commission_final).toBe(0);
    expect(ana.commission_currency).toBe('CUP');
    expect(ana.commission_needs_review).toBe(true);
  });

  it('sin turnos, la comisión es 0 en la base', () => {
    const carla = lineOf(draftInput(), 'w-carla');
    expect(carla.commission_calculated).toEqual({});
    expect(carla.commission_final).toBe(0);
    expect(carla.commission_currency).toBe('CUP');
  });

  it('con las comisiones desactivadas, calculada y final quedan en 0', () => {
    const ana = lineOf(draftInput({ commissions_enabled: false }), 'w-ana');
    expect(ana.commission_calculated).toEqual({});
    expect(ana.commission_final).toBe(0);
    expect(ana.collected).toEqual({ CUP: 20000, USD: 1000 });
  });

  it('salario prellenado con el de referencia, y 0 en la base si no tiene', () => {
    const input = draftInput();
    expect(lineOf(input, 'w-ana')).toMatchObject({ salary: 50000, salary_currency: 'CUP' });
    expect(lineOf(input, 'w-beto')).toMatchObject({ salary: 2000, salary_currency: 'USD' });
    expect(lineOf(input, 'w-carla')).toMatchObject({ salary: 0, salary_currency: 'CUP' });
  });
});

describe('summarizeDayClosing', () => {
  const lines = [
    { worked: true, commission_final: 10000, commission_currency: 'CUP', salary: 20000, salary_currency: 'CUP' },
    { worked: false, commission_final: 5000, commission_currency: 'CUP', salary: 20000, salary_currency: 'CUP' },
  ];

  it('Neto = Cobrado − Comisiones − Salarios, sin las líneas que no trabajaron', () => {
    const summary = summarizeDayClosing(
      { base_currency: 'CUP', exchange_rates: null, collected: { CUP: 100000 } },
      lines
    );
    expect(summary.commissions).toEqual({ CUP: 10000 });
    expect(summary.salaries).toEqual({ CUP: 20000 });
    expect(summary.net).toEqual({ CUP: 70000 });
    expect(summary.net_in_base.total).toBe(70000);
  });

  it('con varias monedas convierte el Neto con las tasas congeladas del cierre', () => {
    const frozen: ExchangeRates = { base: 'CUP', rates: { USD: 500_000_000 } };
    const summary = summarizeDayClosing(
      { base_currency: 'CUP', exchange_rates: frozen, collected: { CUP: 100000, USD: 1000 } },
      lines
    );
    expect(summary.net).toEqual({ CUP: 70000, USD: 1000 });
    // 1000 USD (unidad mínima) × 500 = 500000 CUP: la tasa del cierre, no la de RATES.
    expect(summary.net_in_base.total).toBe(70000 + 500000);
    expect(summary.net_in_base.missing).toEqual([]);
  });
});

describe('validateDayClosingLine', () => {
  const ok = { commission_final: 0, commission_currency: 'CUP', salary: 1000, salary_currency: 'cup' };

  it('acepta montos enteros de 0 o más con moneda', () => {
    expect(validateDayClosingLine(ok)).toEqual([]);
  });

  it('rechaza negativos, decimales y moneda vacía', () => {
    expect(validateDayClosingLine({ ...ok, commission_final: -1 })).toHaveLength(1);
    expect(validateDayClosingLine({ ...ok, salary: 10.5 })).toHaveLength(1);
    expect(validateDayClosingLine({ ...ok, salary_currency: ' ' })).toHaveLength(1);
    expect(validateDayClosingLine({ ...ok, commission_currency: undefined })).toHaveLength(1);
  });
});

describe('dayClosingShareText', () => {
  const format = (amount: number, currency: string) => `${amount} ${currency}`;

  it('incluye fecha, resumen y solo los trabajadores que trabajaron', () => {
    const lines = [
      { worker_name: 'Ana', worked: true, commission_final: 2000, commission_currency: 'CUP', salary: 5000, salary_currency: 'CUP', note: 'Ajuste acordado' },
      { worker_name: 'Beto', worked: false, commission_final: 0, commission_currency: 'CUP', salary: 0, salary_currency: 'CUP' },
    ];
    const summary = summarizeDayClosing(
      { base_currency: 'CUP', exchange_rates: RATES, collected: { CUP: 20000, USD: 10 } },
      lines
    );
    const text = dayClosingShareText({ dateLabel: 'jueves 10 de enero', base_currency: 'CUP', summary, lines, format });

    expect(text).toContain('Cierre del día: jueves 10 de enero');
    expect(text).toContain('Cobrado: 20000 CUP + 10 USD');
    expect(text).toContain('Neto: 13000 CUP + 10 USD (≈ 23000 CUP)');
    expect(text).toContain('• Ana: comisión 2000 CUP, salario 5000 CUP (Ajuste acordado)');
    expect(text).not.toContain('Beto');
  });
});

describe('canManageDayClosings', () => {
  const base: UserProfile = { id: 'u1', business_id: 'b1', role: 'owner', email: 'a@salon.test', updated_at: 0, sync_version: 0 };

  it('solo el dueño', () => {
    expect(canManageDayClosings(base)).toBe(true);
    expect(canManageDayClosings({ ...base, role: 'worker', worker_id: 'w1' })).toBe(false);
  });

  it('"Mis días" solo para el trabajador con su cuenta vinculada', () => {
    expect(canViewOwnDayClosings({ ...base, role: 'worker', worker_id: 'w1' })).toBe(true);
    expect(canViewOwnDayClosings({ ...base, role: 'worker' })).toBe(false);
    expect(canViewOwnDayClosings(base)).toBe(false);
  });
});

describe('workerIncomeStats', () => {
  const line = (closing_date: string, commission: number, salary: number, extra: Partial<WorkerIncomeLine> = {}): WorkerIncomeLine => ({
    closing_date,
    worked: true,
    commission_final: commission,
    commission_currency: 'CUP',
    salary,
    salary_currency: 'CUP',
    ...extra,
  });

  it('promedia por día trabajado e ignora los días con "Trabajó hoy" apagado', () => {
    // 2030-01-07 es lunes.
    const stats = workerIncomeStats([
      line('2030-01-07', 1000, 3000),
      line('2030-01-08', 2000, 3000),
      line('2030-01-09', 9999, 9999, { worked: false }),
    ]);
    expect(stats.days_worked).toBe(2);
    expect(stats.total_income).toEqual({ CUP: 9000 });
    expect(stats.average_income).toEqual({ CUP: 4500 });
    expect(stats.average_commission).toEqual({ CUP: 1500 });
    expect(stats.best_weekday).toBe(2);
  });

  it('con monedas distintas promedia cada una por separado, sin convertir', () => {
    const stats = workerIncomeStats([
      line('2030-01-07', 0, 3000),
      line('2030-01-08', 10, 3000, { commission_currency: 'USD' }),
    ]);
    expect(stats.total_income).toEqual({ CUP: 6000, USD: 10 });
    expect(stats.average_income).toEqual({ CUP: 3000, USD: 5 });
  });

  it('mejor día con empate: más días trabajados y después el primero de la semana', () => {
    // Lunes 07 y 14 con 3000; martes 08 con 3000; domingo 13 con 3000.
    const tie = workerIncomeStats([
      line('2030-01-08', 0, 3000),
      line('2030-01-13', 0, 3000),
      line('2030-01-07', 0, 3000),
      line('2030-01-14', 0, 3000),
    ]);
    expect(tie.best_weekday).toBe(1);
    const sameDays = workerIncomeStats([line('2030-01-13', 0, 3000), line('2030-01-08', 0, 3000)]);
    expect(sameDays.best_weekday).toBe(2);
  });

  it('sin días trabajados no hay promedios ni mejor día', () => {
    const stats = workerIncomeStats([line('2030-01-07', 0, 0, { worked: false })]);
    expect(stats).toMatchObject({ days_worked: 0, average_income: {}, best_weekday: null });
  });

  it('weekdayOf no depende de la zona horaria', () => {
    expect(weekdayOf('2030-01-07')).toBe(1);
    expect(weekdayOf('2030-01-13')).toBe(0);
  });
});

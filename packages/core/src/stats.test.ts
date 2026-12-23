import { describe, it, expect } from 'vitest';
import type { ExchangeRates } from './currency';
import {
  appointmentStats,
  averageNetChange,
  closingStats,
  statsCurrencies,
  type AppointmentForStats,
  type ClosingForStats,
  type ClosingLineForStats,
} from './stats';

/** 1 USD = 1000 CUP. */
const RATES: ExchangeRates = { base: 'CUP', rates: { USD: 1_000_000_000 } };

const line = (workerId: string, extra: Partial<ClosingLineForStats> = {}): ClosingLineForStats => ({
  worker_id: workerId,
  worked: true,
  collected: { CUP: 10000 },
  commission_calculated: { CUP: 1000 },
  commission_paid: { CUP: 1000 },
  salary_paid: { CUP: 2000 },
  ...extra,
});

const closing = (date: string, collected: Record<string, number>, lines: ClosingLineForStats[], extra: Partial<ClosingForStats> = {}): ClosingForStats => ({
  closing_date: date,
  base_currency: 'CUP',
  exchange_rates: RATES,
  collected,
  lines,
  ...extra,
});

describe('closingStats', () => {
  it('período vacío: sin días, sin promedios ni costo', () => {
    const stats = closingStats([], 'CUP');
    expect(stats).toMatchObject({ days: 0, net: 0, average_net: null, best_weekday: null, staff_cost_ratio: null });
  });

  it('neto, promedio, costo de personal y mejor y peor día', () => {
    // 2030-01-07 lunes: 10000 − 3000 = 7000. 2030-01-08 martes: 20000 − 3000 = 17000.
    const stats = closingStats(
      [closing('2030-01-07', { CUP: 10000 }, [line('ana')]), closing('2030-01-08', { CUP: 20000 }, [line('ana')])],
      'CUP',
    );
    expect(stats).toMatchObject({ days: 2, collected: 30000, commissions: 2000, salaries: 4000, net: 24000, average_net: 12000 });
    expect(stats.staff_cost_ratio).toBeCloseTo(0.2);
    expect(stats.best_weekday).toEqual({ weekday: 2, average: 17000 });
    expect(stats.worst_weekday).toEqual({ weekday: 1, average: 7000 });
  });

  it('cada cierre usa sus tasas congeladas', () => {
    const old: ExchangeRates = { base: 'CUP', rates: { USD: 500_000_000 } };
    const stats = closingStats(
      [
        closing('2030-01-07', { USD: 100 }, [], { exchange_rates: old }),
        closing('2030-01-08', { USD: 100 }, []),
      ],
      'CUP',
    );
    // 100 × 500 + 100 × 1000.
    expect(stats.collected).toBe(150000);
  });

  it('un día sin tasa o con otra moneda base no suma y se informa', () => {
    const stats = closingStats(
      [
        closing('2030-01-07', { EUR: 100 }, []),
        closing('2030-01-08', { ARS: 100 }, [], { base_currency: 'ARS' }),
        closing('2030-01-09', { CUP: 5000 }, []),
      ],
      'CUP',
    );
    expect(stats.days).toBe(1);
    expect(stats.skipped_days).toBe(2);
    expect(stats.collected).toBe(5000);
  });

  it('por trabajador: ingreso, lo que genera y ajustes; sin "Trabajó hoy" no cuenta', () => {
    const stats = closingStats(
      [
        closing('2030-01-07', { CUP: 10000 }, [line('ana', { commission_paid: { CUP: 1500 } }), line('beto', { worked: false })]),
        closing('2030-01-08', { CUP: 10000 }, [line('ana')]),
      ],
      'CUP',
    );
    expect(stats.per_worker).toHaveLength(1);
    expect(stats.per_worker[0]).toMatchObject({
      worker_id: 'ana',
      days_worked: 2,
      income: 6500,
      average_income: 3250,
      generated: 20000,
      adjustments: 1,
      adjustment_total: 500,
    });
  });

  it('"Solo USD": solo lo movido en USD, sin convertir y sin saltear días sin tasa', () => {
    const closings = [
      closing('2030-01-07', { CUP: 10000, USD: 20 }, [
        line('ana', { collected: { CUP: 10000, USD: 20 }, commission_calculated: { USD: 4 }, commission_paid: { USD: 5 }, salary_paid: { CUP: 2000 } }),
      ]),
      closing('2030-01-08', { USD: 10 }, [line('ana', { collected: { USD: 10 }, commission_paid: {}, commission_calculated: {}, salary_paid: {} })], {
        exchange_rates: null,
      }),
    ];
    const usd = closingStats(closings, 'CUP', 'USD');
    expect(usd).toMatchObject({ currency: 'USD', days: 2, skipped_days: 0, collected: 30, commissions: 5, salaries: 0, net: 25, average_net: 13 });
    expect(usd.staff_cost_ratio).toBeCloseTo(5 / 30);
    expect(usd.per_worker[0]).toMatchObject({ days_worked: 2, income: 5, generated: 30, adjustments: 1, adjustment_total: 1 });
    // En la base, el segundo día no tiene tasas y no entra.
    expect(closingStats(closings, 'CUP')).toMatchObject({ currency: 'CUP', days: 1, skipped_days: 1 });
  });

  it('compara el neto promedio con el período anterior', () => {
    const current = closingStats([closing('2030-02-04', { CUP: 13000 }, [line('ana')])], 'CUP');
    const previous = closingStats([closing('2030-01-07', { CUP: 13000 }, []), closing('2030-01-08', { CUP: 7000 }, [])], 'CUP');
    // 10000 frente a 10000.
    expect(averageNetChange(current, previous)).toBe(0);
    expect(averageNetChange(current, closingStats([], 'CUP'))).toBeNull();
  });
});

describe('appointmentStats', () => {
  const appt = (extra: Partial<AppointmentForStats>): AppointmentForStats => ({
    date: '2030-01-07',
    start_time: '10:00',
    status: 'done',
    client_id: 'clara',
    collected: { CUP: 1000 },
    // Un solo servicio: todo lo cobrado es suyo.
    services: [{ service_id: 'corte', collected: extra.collected ?? { CUP: 1000 } }],
    ...extra,
  });
  const base = { lastVisitByClient: {}, today: '2030-03-01', inactiveDays: 45, baseCurrency: 'CUP', rates: RATES };

  it('clientes y servicios que más aportan, solo con turnos Finalizados', () => {
    const stats = appointmentStats({
      ...base,
      appointments: [
        appt({ client_id: 'clara', collected: { CUP: 1000 } }),
        appt({ client_id: 'clara', collected: { USD: 2 } }),
        appt({ client_id: 'luis', collected: { CUP: 5000 }, services: [{ service_id: 'corte', collected: { CUP: 1250 } }, { service_id: 'color', collected: { CUP: 3750 } }] }),
        appt({ client_id: 'mara', status: 'cancelled', collected: { CUP: 99999 } }),
      ],
    });
    expect(stats.top_clients.map((c) => [c.id, c.total, c.count])).toEqual([['luis', 5000, 1], ['clara', 3000, 2]]);
    expect(stats.top_services_by_count[0]).toMatchObject({ id: 'corte', count: 3 });
    // Luis: corte 1250 y color 3750. Clara: corte 1000 + 2000.
    expect(stats.top_services_by_revenue.map((s) => [s.id, s.total])).toEqual([['corte', 4250], ['color', 3750]]);
  });

  it('un servicio compartido por dos personas cuenta una vez y suma los dos cobros', () => {
    const stats = appointmentStats({
      ...base,
      appointments: [
        appt({ collected: { CUP: 3000 }, services: [{ service_id: 'color', collected: { CUP: 2000 } }, { service_id: 'color', collected: { CUP: 1000 } }] }),
      ],
    });
    expect(stats.top_services_by_count).toEqual([{ id: 'color', count: 1, total: 0 }]);
    expect(stats.top_services_by_revenue).toEqual([{ id: 'color', count: 0, total: 3000 }]);
  });

  it('clientes que no vuelven según el umbral de días', () => {
    const stats = appointmentStats({
      ...base,
      appointments: [],
      lastVisitByClient: { clara: '2030-02-20', luis: '2030-01-10', mara: '2029-12-01' },
    });
    // Hasta el 2030-03-01: Clara 9 días, Luis 50, Mara 90.
    expect(stats.lapsed_clients.map((c) => [c.id, c.days_since])).toEqual([['luis', 50], ['mara', 90]]);
  });

  it('horas pico sin Cancelados y tasas de Ausente y Cancelado por día', () => {
    const stats = appointmentStats({
      ...base,
      appointments: [
        appt({ start_time: '10:00' }),
        appt({ start_time: '10:30', status: 'no_show' }),
        appt({ start_time: '16:00', status: 'cancelled' }),
        appt({ start_time: '16:00', date: '2030-01-08' }),
      ],
    });
    expect(stats.peak_hours).toEqual([{ hour: 10, count: 2 }, { hour: 16, count: 1 }]);
    expect(stats.no_show_by_weekday[0]).toMatchObject({ weekday: 1, total: 3 });
    expect(stats.no_show_by_weekday[0]?.no_show_rate).toBeCloseTo(1 / 3);
    expect(stats.no_show_by_weekday[0]?.cancelled_rate).toBeCloseTo(1 / 3);
  });

  it('"Solo USD": rankings con lo cobrado en USD, sin convertir', () => {
    const stats = appointmentStats({
      ...base,
      onlyCurrency: 'USD',
      appointments: [
        appt({ client_id: 'clara', collected: { CUP: 1000, USD: 2 } }),
        appt({ client_id: 'luis', collected: { CUP: 5000 } }),
        appt({ client_id: 'mara', collected: { EUR: 10 } }),
      ],
    });
    expect(stats.top_clients.map((c) => [c.id, c.total])).toEqual([['clara', 2]]);
    expect(stats.unconverted_currencies).toEqual([]);
  });

  it('monedas del período: la base primero, sin montos en 0 ni turnos sin Finalizar', () => {
    expect(
      statsCurrencies(
        [closing('2030-01-07', { CUP: 100 }, [line('ana', { commission_paid: { USD: 1, EUR: 0 } })])],
        [appt({ collected: { ARS: 5 } }), appt({ status: 'cancelled', collected: { BRL: 5 } })],
        'cup'
      )
    ).toEqual(['CUP', 'ARS', 'USD']);
  });

  it('informa las monedas sin tasa', () => {
    const stats = appointmentStats({ ...base, appointments: [appt({ collected: { EUR: 10 } })] });
    expect(stats.unconverted_currencies).toEqual(['EUR']);
  });
});

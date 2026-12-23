import { describe, it, expect } from 'vitest';
import { splitByWorker } from './appointmentLines';
import {
  apportionAmount,
  areCommissionsEnabled,
  buildDashboardSummary,
  calculateWorkerCommission as calculateFromShares,
  resolveCommissionRule,
  validateCommissionRule,
  type WorkerCommission,
  type WorkerCommissionConfig,
} from './commissions';

/** Turno con lo cobrado en total y los servicios con su precio: el cobro no dice qué paga. */
type CommissionableAppointment = {
  appointment_id: string;
  collected: Record<string, number>;
  services: { service_id: string; price_weight: number }[];
};

/** Comisión de un trabajador que hizo todos los servicios de cada turno (como antes de 00035). */
function calculateWorkerCommission(
  config: WorkerCommissionConfig,
  appointments: CommissionableAppointment[],
  base: string
): WorkerCommission {
  const shares = appointments.flatMap((appt) =>
    splitByWorker({
      appointment_id: appt.appointment_id,
      worker_id: config.worker_id,
      lines: appt.services.map((service, i) => ({ line_id: `l${i}`, ...service })),
      payments: Object.entries(appt.collected).map(([currency, amount]) => ({ currency, amount })),
    })
  );
  return calculateFromShares(config, shares.map((s) => s.share), base);
}

const pct = (value: number): WorkerCommissionConfig['default_rule'] => ({
  commission_type: 'percentage',
  commission_value: value,
});

const fixed = (value: number, currency = 'ARS'): WorkerCommissionConfig['default_rule'] => ({
  commission_type: 'fixed_per_service',
  commission_value: value,
  commission_currency: currency,
});

/** Turno de un solo servicio, el caso más común. */
function singleService(
  id: string,
  collected: number,
  serviceId = 's1',
  price = collected
): CommissionableAppointment {
  return {
    appointment_id: id,
    collected: collected === 0 ? {} : { ARS: collected },
    services: [{ service_id: serviceId, price_weight: price }],
  };
}

describe('areCommissionsEnabled', () => {
  it('es true cuando el negocio tiene el flag activado', () => {
    expect(areCommissionsEnabled({ commissions_enabled: true })).toBe(true);
  });

  it('es false cuando el flag está apagado', () => {
    expect(areCommissionsEnabled({ commissions_enabled: false })).toBe(false);
  });
});

describe('apportionAmount', () => {
  it('reparte en proporción a los pesos', () => {
    expect(apportionAmount(10000, [6000, 4000])).toEqual([6000, 4000]);
  });

  it('la suma de las partes es siempre el total, aun con restos', () => {
    const parts = apportionAmount(100, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100);
    expect(parts).toEqual([34, 33, 33]);
  });

  it('divide en partes iguales si todos los pesos son cero', () => {
    expect(apportionAmount(900, [0, 0, 0])).toEqual([300, 300, 300]);
  });

  it('devuelve arreglo vacío sin servicios', () => {
    expect(apportionAmount(500, [])).toEqual([]);
  });

  it('un solo servicio se lleva todo', () => {
    expect(apportionAmount(4500, [999])).toEqual([4500]);
  });
});

describe('calculateWorkerCommission', () => {
  // F9 (2026-12-15): el porcentaje se calcula por cobro, en la moneda en que se cobró.
  it('calcula el porcentaje en cada moneda cobrada, sin convertir', () => {
    const result = calculateWorkerCommission(
      { worker_id: 'w1', default_rule: pct(10) },
      [
        {
          appointment_id: 'a1',
          collected: { USD: 2000, COP: 5000000 },
          services: [{ service_id: 's1', price_weight: 100 }],
        },
      ],
      'COP'
    );
    expect(result.total_commission).toEqual({ USD: 200, COP: 500000 });
    expect(result.total_collected).toEqual({ USD: 2000, COP: 5000000 });
  });

  it('el monto fijo va en la moneda de la regla, o en la base si no la indica', () => {
    const result = calculateWorkerCommission(
      {
        worker_id: 'w1',
        default_rule: { commission_type: 'fixed_per_service', commission_value: 500 },
        overrides: { s2: fixed(300, 'USD') },
      },
      [
        {
          appointment_id: 'a1',
          collected: { COP: 100000 },
          services: [
            { service_id: 's1', price_weight: 1 },
            { service_id: 's2', price_weight: 1 },
          ],
        },
      ],
      'COP'
    );
    expect(result.total_commission).toEqual({ COP: 500, USD: 300 });
  });

  it('calcula comisión por porcentaje sobre lo recaudado de cada turno', () => {
    const result = calculateWorkerCommission(
      { worker_id: 'w1', default_rule: pct(40) },
      [singleService('a1', 10000), singleService('a2', 5000)],
      'ARS'
    );
    expect(result.lines[0].commission).toEqual({ ARS: 4000 });
    expect(result.lines[1].commission).toEqual({ ARS: 2000 });
    expect(result.total_commission).toEqual({ ARS: 6000 });
    expect(result.total_collected).toEqual({ ARS: 15000 });
  });

  it('calcula comisión fija por cantidad de servicios del turno', () => {
    const appts: CommissionableAppointment[] = [
      {
        appointment_id: 'a1',
        collected: { ARS: 10000 },
        services: [
          { service_id: 's1', price_weight: 6000 },
          { service_id: 's2', price_weight: 4000 },
        ],
      },
    ];
    const result = calculateWorkerCommission(
      { worker_id: 'w2', default_rule: fixed(1500) },
      appts,
      'ARS'
    );
    expect(result.total_commission).toEqual({ ARS: 3000 });
  });

  it('la comisión fija es independiente de lo recaudado', () => {
    const result = calculateWorkerCommission({ worker_id: 'w2', default_rule: fixed(1000) }, [
      {
        appointment_id: 'a1',
        collected: {},
        services: [
          { service_id: 's1', price_weight: 100 },
          { service_id: 's2', price_weight: 100 },
          { service_id: 's3', price_weight: 100 },
        ],
      },
    ], 'ARS');
    expect(result.total_commission).toEqual({ ARS: 3000 });
  });

  it('aplica la excepción por servicio en lugar de la regla por defecto', () => {
    const result = calculateWorkerCommission(
      {
        worker_id: 'w1',
        default_rule: pct(40),
        overrides: { s2: pct(50) },
      },
      [
        {
          appointment_id: 'a1',
          collected: { ARS: 10000 },
          services: [
            { service_id: 's1', price_weight: 6000 },
            { service_id: 's2', price_weight: 4000 },
          ],
        },
      ],
      'ARS'
    );
    // 6000 al 40% = 2400, 4000 al 50% = 2000.
    expect(result.total_commission).toEqual({ ARS: 4400 });
    expect(result.overridden_service_count).toBe(1);
  });

  it('permite combinar porcentaje por defecto con una excepción de monto fijo', () => {
    const result = calculateWorkerCommission(
      {
        worker_id: 'w1',
        default_rule: pct(40),
        overrides: { s2: fixed(500) },
      },
      [
        {
          appointment_id: 'a1',
          collected: { ARS: 10000 },
          services: [
            { service_id: 's1', price_weight: 6000 },
            { service_id: 's2', price_weight: 4000 },
          ],
        },
      ],
      'ARS'
    );
    // 6000 al 40% = 2400, mas 500 fijos del servicio con excepción.
    expect(result.total_commission).toEqual({ ARS: 2900 });
  });

  it('sin excepciones da el mismo total que aplicar el porcentaje al recaudado', () => {
    const appt: CommissionableAppointment = {
      appointment_id: 'a1',
      collected: { ARS: 9999 },
      services: [
        { service_id: 's1', price_weight: 3333 },
        { service_id: 's2', price_weight: 3333 },
        { service_id: 's3', price_weight: 3333 },
      ],
    };
    const result = calculateWorkerCommission(
      { worker_id: 'w1', default_rule: pct(33) },
      [appt],
      'ARS'
    );
    expect(result.total_commission).toEqual({ ARS: Math.round((9999 * 33) / 100) });
  });

  it('un turno sin servicios registrados aporta el porcentaje por defecto', () => {
    const result = calculateWorkerCommission(
      { worker_id: 'w1', default_rule: pct(40) },
      [{ appointment_id: 'a1', collected: { ARS: 10000 }, services: [] }],
      'ARS'
    );
    expect(result.total_commission).toEqual({ ARS: 4000 });
    expect(result.lines[0].service_count).toBe(0);
  });

  it('un turno sin servicios no aporta nada en el modelo de monto fijo', () => {
    const result = calculateWorkerCommission(
      { worker_id: 'w2', default_rule: fixed(1500) },
      [{ appointment_id: 'a1', collected: { ARS: 10000 }, services: [] }],
      'ARS'
    );
    expect(result.total_commission).toEqual({});
  });

  it('devuelve totales en cero y sin líneas para un trabajador sin turnos', () => {
    const result = calculateWorkerCommission({ worker_id: 'w1', default_rule: pct(50) }, [], 'ARS');
    expect(result.total_commission).toEqual({});
    expect(result.total_collected).toEqual({});
    expect(result.lines).toEqual([]);
  });

  it('porcentaje de un turno sin recaudado aporta 0', () => {
    const result = calculateWorkerCommission({ worker_id: 'w1', default_rule: pct(40) }, [
      singleService('a1', 0, 's1', 5000),
    ], 'ARS');
    expect(result.total_commission).toEqual({});
  });
});

describe('resolveCommissionRule', () => {
  const config: WorkerCommissionConfig = {
    worker_id: 'w1',
    default_rule: pct(40),
    overrides: { s2: pct(60) },
  };

  it('usa la excepción cuando el servicio la tiene', () => {
    expect(resolveCommissionRule(config, 's2').commission_value).toBe(60);
  });

  it('cae a la regla por defecto cuando el servicio no tiene excepción', () => {
    expect(resolveCommissionRule(config, 's1').commission_value).toBe(40);
  });
});

describe('validateCommissionRule', () => {
  it('acepta un porcentaje válido', () => {
    expect(validateCommissionRule({ commission_type: 'percentage', commission_value: 40 })).toEqual(
      []
    );
  });

  it('rechaza un porcentaje mayor a 100', () => {
    expect(
      validateCommissionRule({ commission_type: 'percentage', commission_value: 120 })
    ).toContain('El porcentaje de comisión no puede superar 100');
  });

  it('rechaza valores negativos o no enteros', () => {
    expect(
      validateCommissionRule({ commission_type: 'percentage', commission_value: -1 })
    ).toContain('El valor de comisión debe ser un número entero de 0 o mayor');
    expect(
      validateCommissionRule({ commission_type: 'percentage', commission_value: 10.5 })
    ).toContain('El valor de comisión debe ser un número entero de 0 o mayor');
  });

  it('exige moneda ISO en el monto fijo', () => {
    expect(
      validateCommissionRule({ commission_type: 'fixed_per_service', commission_value: 1500 })
    ).toContain(
      'La comisión fija necesita una moneda con código ISO de tres letras, por ejemplo ARS'
    );
    expect(
      validateCommissionRule({
        commission_type: 'fixed_per_service',
        commission_value: 1500,
        commission_currency: 'ARS',
      })
    ).toEqual([]);
  });

  it('rechaza un tipo desconocido', () => {
    expect(validateCommissionRule({ commission_type: 'otro', commission_value: 1 })).toContain(
      'El tipo de comisión debe ser "percentage" o "fixed_per_service"'
    );
  });
});

describe('buildDashboardSummary', () => {
  it('agrega cobrado, comisiones y neto de todos los trabajadores, por moneda', () => {
    const perWorker: WorkerCommission[] = [
      {
        worker_id: 'w1',
        commission_type: 'percentage',
        commission_value: 40,
        overridden_service_count: 0,
        total_collected: { ARS: 10000, USD: 2000 },
        total_commission: { ARS: 4000, USD: 800 },
        lines: [
          {
            appointment_id: 'a1',
            collected: { ARS: 10000, USD: 2000 },
            service_count: 1,
            commission: { ARS: 4000, USD: 800 },
          },
        ],
      },
      {
        worker_id: 'w2',
        commission_type: 'fixed_per_service',
        commission_value: 1500,
        overridden_service_count: 0,
        total_collected: { ARS: 6000 },
        total_commission: { ARS: 3000 },
        lines: [
          { appointment_id: 'a2', collected: { ARS: 6000 }, service_count: 2, commission: { ARS: 3000 } },
        ],
      },
    ];
    const summary = buildDashboardSummary(perWorker);
    expect(summary.completed_appointments).toBe(2);
    expect(summary.total_collected).toEqual({ ARS: 16000, USD: 2000 });
    expect(summary.total_commissions).toEqual({ ARS: 7000, USD: 800 });
    expect(summary.net).toEqual({ ARS: 9000, USD: 1200 });
  });

  it('un turno compartido por dos trabajadores cuenta una sola vez', () => {
    const shares = splitByWorker({
      appointment_id: 'a1',
      worker_id: 'w1',
      lines: [
        { line_id: 'l1', service_id: 's1', price_weight: 1 },
        { line_id: 'l2', service_id: 's2', worker_id: 'w2', price_weight: 1 },
      ],
      payments: [{ amount: 3000, currency: 'ARS', line_id: 'l1' }, { amount: 1000, currency: 'ARS', line_id: 'l2' }],
    });
    const summary = buildDashboardSummary(
      shares.map((s) => calculateFromShares({ worker_id: s.worker_id, default_rule: pct(10) }, [s.share], 'ARS'))
    );
    expect(summary.completed_appointments).toBe(1);
    expect(summary.total_collected).toEqual({ ARS: 4000 });
    expect(summary.per_worker.map((w) => w.total_commission)).toEqual([{ ARS: 300 }, { ARS: 100 }]);
  });

  it('devuelve vacíos para un período sin trabajadores con turnos', () => {
    const summary = buildDashboardSummary([]);
    expect(summary.completed_appointments).toBe(0);
    expect(summary.net).toEqual({});
    expect(summary.per_worker).toEqual([]);
  });
});

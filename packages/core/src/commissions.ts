import { addAmounts, type CurrencyAmounts } from './currency';
import type { BusinessConfig, Worker } from './types';

/**
 * Indica si el negocio usa el sistema de comisiones. La feature es opcional y
 * está apagada por defecto; cuando está apagada, el llamador debe omitir el
 * cálculo de comisiones y no mostrar la vista de comisiones ni el dashboard.
 */
export function areCommissionsEnabled(
  config: Pick<BusinessConfig, 'commissions_enabled'>
): boolean {
  return config.commissions_enabled === true;
}

/**
 * Regla de comisión: un porcentaje de lo recaudado o un monto fijo por servicio
 * prestado. Es la misma forma tanto para la regla por defecto del trabajador
 * como para una excepción por servicio.
 */
export type CommissionRule = {
  commission_type: Worker['commission_type'];
  /** Porcentaje (0–100) o monto fijo entero en la unidad mínima. */
  commission_value: number;
  /** Solo para fixed_per_service: moneda ISO del monto fijo. */
  commission_currency?: string;
};

/**
 * Configuración de comisión de un trabajador: una regla por defecto y, opcional,
 * excepciones por servicio. La regla más específica gana: si el servicio tiene
 * excepción se usa esa, si no la regla por defecto.
 */
export type WorkerCommissionConfig = {
  worker_id: string;
  default_rule: CommissionRule;
  /** Excepciones indexadas por service_id. */
  overrides?: Record<string, CommissionRule>;
};

/** Servicio prestado en un turno, con su precio snapshot de la tabla puente. */
export type CommissionableServiceLine = {
  service_id: string;
  /** Precio snapshot (entero). Solo pondera el reparto de lo cobrado entre servicios. */
  price_weight: number;
};

/**
 * Turno finalizado de un trabajador, ya enriquecido con los datos que el cálculo
 * de comisión necesita. El repositorio de la app arma esta forma leyendo el turno,
 * sus cobros (sumCollectedByCurrency) y los servicios de la tabla puente
 * appointment_services. El cálculo es puro: no accede a la base.
 */
export type CommissionableAppointment = {
  appointment_id: string;
  /** Lo cobrado del turno por moneda real (F9: nunca convertido). */
  collected: CurrencyAmounts;
  /** Servicios del turno. Vacío si el turno no tiene filas puente. */
  services: CommissionableServiceLine[];
};

/** Parte de comisión de un turno individual dentro del total del período. */
export type CommissionLine = {
  appointment_id: string;
  collected: CurrencyAmounts;
  service_count: number;
  /** Comisión del turno por moneda (entero, unidad mínima). */
  commission: CurrencyAmounts;
};

/** Comisión de un trabajador en un período. */
export type WorkerCommission = {
  worker_id: string;
  commission_type: Worker['commission_type'];
  commission_value: number;
  /** Cantidad de servicios del período con una excepción aplicada. */
  overridden_service_count: number;
  /** Lo cobrado en los turnos del período, por moneda. */
  total_collected: CurrencyAmounts;
  /** Comisión total del período, por moneda. */
  total_commission: CurrencyAmounts;
  lines: CommissionLine[];
};

/**
 * Reparte un monto entero entre varios pesos sin perder ni inventar unidades:
 * la suma de las partes es siempre exactamente `total`. Reparte por el método
 * del resto mayor, y si todos los pesos son 0 (o no hay precios snapshot)
 * divide en partes iguales.
 */
export function apportionAmount(total: number, weights: number[]): number[] {
  if (weights.length === 0) {
    return [];
  }

  const weightSum = weights.reduce((sum, w) => sum + Math.max(w, 0), 0);
  const safeWeights =
    weightSum > 0 ? weights.map((w) => Math.max(w, 0)) : weights.map(() => 1);
  const safeSum = weightSum > 0 ? weightSum : weights.length;

  const parts = safeWeights.map((w) => Math.floor((total * w) / safeSum));
  let remainder = total - parts.reduce((sum, p) => sum + p, 0);

  // El resto se reparte de a una unidad, empezando por los pesos más grandes,
  // para que la suma cierre exactamente contra el total.
  const order = safeWeights
    .map((w, index) => ({ w, index }))
    .sort((a, b) => b.w - a.w || a.index - b.index);

  let cursor = 0;
  while (remainder > 0 && order.length > 0) {
    parts[order[cursor % order.length].index] += 1;
    remainder -= 1;
    cursor += 1;
  }

  return parts;
}

/** Devuelve la regla que aplica a un servicio: la excepción si existe, si no la por defecto. */
export function resolveCommissionRule(
  config: WorkerCommissionConfig,
  serviceId: string
): CommissionRule {
  return config.overrides?.[serviceId] ?? config.default_rule;
}

/**
 * Calcula la comisión de un trabajador sobre sus turnos finalizados del período,
 * aplicando por cada servicio la regla que le corresponde (excepción por servicio
 * si existe, si no la regla por defecto del trabajador).
 *
 *  - percentage: porcentaje de lo cobrado, POR COBRO Y EN SU MONEDA (decisión F9): 10% de
 *    20 USD son 2 USD y 10% de 50.000 COP son 5.000 COP. Cuando el turno tiene varios
 *    servicios, lo cobrado en cada moneda se reparte entre ellos en proporción a su precio
 *    snapshot (apportionAmount) y cada parte se multiplica por su propio porcentaje.
 *  - fixed_per_service: monto fijo por cada servicio prestado, en la moneda de la regla
 *    (la base del negocio si la regla no la indica), sin importar lo cobrado.
 *
 * Los porcentajes se acumulan como numerador entero por moneda y se redondean UNA vez por
 * turno y moneda, así no se acumula error de redondeo servicio por servicio.
 *
 * Un turno sin filas puente (sin servicios registrados) aporta el porcentaje de
 * la regla por defecto sobre lo cobrado, y nada en el modelo de monto fijo.
 */
export function calculateWorkerCommission(
  config: WorkerCommissionConfig,
  appointments: CommissionableAppointment[],
  baseCurrency: string
): WorkerCommission {
  const base = baseCurrency.trim().toUpperCase();
  let overriddenServiceCount = 0;

  const lines: CommissionLine[] = appointments.map((appt) => {
    const percentageNumerator: CurrencyAmounts = {};
    let fixed: CurrencyAmounts = {};
    const addNumerator = (currency: string, value: number) => {
      percentageNumerator[currency] = (percentageNumerator[currency] ?? 0) + value;
    };

    if (appt.services.length === 0) {
      if (config.default_rule.commission_type === 'percentage') {
        for (const [currency, amount] of Object.entries(appt.collected)) {
          addNumerator(currency, amount * config.default_rule.commission_value);
        }
      }
    } else {
      const rules = appt.services.map((service) => {
        const override = config.overrides?.[service.service_id];
        if (override) overriddenServiceCount += 1;
        return override ?? config.default_rule;
      });

      for (const [currency, amount] of Object.entries(appt.collected)) {
        const shares = apportionAmount(
          amount,
          appt.services.map((s) => s.price_weight)
        );
        rules.forEach((rule, index) => {
          if (rule.commission_type === 'percentage') {
            addNumerator(currency, shares[index] * rule.commission_value);
          }
        });
      }

      rules.forEach((rule) => {
        if (rule.commission_type !== 'percentage') {
          const currency = rule.commission_currency?.trim().toUpperCase() || base;
          fixed = addAmounts(fixed, { [currency]: rule.commission_value });
        }
      });
    }

    const fromPercentage: CurrencyAmounts = {};
    for (const [currency, numerator] of Object.entries(percentageNumerator)) {
      fromPercentage[currency] = Math.round(numerator / 100);
    }

    return {
      appointment_id: appt.appointment_id,
      collected: appt.collected,
      service_count: appt.services.length,
      commission: addAmounts(fromPercentage, fixed),
    };
  });

  return {
    worker_id: config.worker_id,
    commission_type: config.default_rule.commission_type,
    commission_value: config.default_rule.commission_value,
    overridden_service_count: overriddenServiceCount,
    total_collected: lines.reduce<CurrencyAmounts>((sum, line) => addAmounts(sum, line.collected), {}),
    total_commission: lines.reduce<CurrencyAmounts>((sum, line) => addAmounts(sum, line.commission), {}),
    lines,
  };
}

/**
 * Valida una regla de comisión de forma intrínseca: valor entero no negativo,
 * porcentaje que no supere 100 y, para monto fijo, moneda ISO de tres letras.
 * Mismas reglas que validateWorker, reutilizables para las excepciones por
 * servicio.
 */
export function validateCommissionRule(rule: {
  commission_type?: string;
  commission_value?: number;
  commission_currency?: string;
}): string[] {
  const errors: string[] = [];

  if (
    !rule.commission_type ||
    !['percentage', 'fixed_per_service'].includes(rule.commission_type)
  ) {
    errors.push('El tipo de comisión debe ser "percentage" o "fixed_per_service"');
  }

  if (
    rule.commission_value == null ||
    !Number.isSafeInteger(rule.commission_value) ||
    rule.commission_value < 0
  ) {
    errors.push('El valor de comisión debe ser un número entero de 0 o mayor');
  }

  if (
    rule.commission_type === 'percentage' &&
    rule.commission_value != null &&
    rule.commission_value > 100
  ) {
    errors.push('El porcentaje de comisión no puede superar 100');
  }

  if (rule.commission_type === 'fixed_per_service') {
    const currency = rule.commission_currency?.trim().toUpperCase();
    if (!currency || !/^[A-Z]{3}$/.test(currency)) {
      errors.push(
        'La comisión fija necesita una moneda con código ISO de tres letras, por ejemplo ARS'
      );
    }
  }

  return errors;
}

/** Resumen del dashboard del owner para un período, por moneda real (F9). */
export type DashboardSummary = {
  /** Turnos finalizados considerados en el período. */
  completed_appointments: number;
  /** Total cobrado en el período, por moneda. */
  total_collected: CurrencyAmounts;
  /** Total de comisiones del período, por moneda. */
  total_commissions: CurrencyAmounts;
  /** Cobrado menos comisiones, por moneda. */
  net: CurrencyAmounts;
  /** Comisión por trabajador del período. */
  per_worker: WorkerCommission[];
};

/**
 * Agrega las comisiones de todos los trabajadores del período en un resumen para
 * el dashboard del owner. Todo por moneda real; la conversión a la base es de la UI.
 */
export function buildDashboardSummary(perWorker: WorkerCommission[]): DashboardSummary {
  const total_collected = perWorker.reduce<CurrencyAmounts>(
    (sum, w) => addAmounts(sum, w.total_collected),
    {}
  );
  const total_commissions = perWorker.reduce<CurrencyAmounts>(
    (sum, w) => addAmounts(sum, w.total_commission),
    {}
  );
  const negatedCommissions: CurrencyAmounts = {};
  for (const [currency, amount] of Object.entries(total_commissions)) {
    negatedCommissions[currency] = -amount;
  }

  return {
    completed_appointments: perWorker.reduce((sum, w) => sum + w.lines.length, 0),
    total_collected,
    total_commissions,
    net: addAmounts(total_collected, negatedCommissions),
    per_worker: perWorker,
  };
}

import { convertToBase, type CurrencyAmounts, type ExchangeRates } from '@turnos/core';

import { formatMoney } from './money';

/**
 * Presentación de montos por moneda (F9). Los montos reales nunca se convierten; el total en la
 * moneda base es aproximado y se arma con las tasas de Ajustes. Módulo puro, sin React Native.
 */
export type AmountsDisplay = {
  /** Montos reales, uno por moneda (la base primero): "$20,00 USD + $50.000 COP". */
  text: string;
  /** Aviso cuando falta alguna tasa o las tasas son de otra moneda base; si no, null. */
  note: string | null;
  /**
   * Total en la moneda base, sin "≈": el monto mismo si todo está en la base, o la conversión
   * con las tasas si hay otras monedas. Null si no se puede calcular (falta una tasa).
   */
  baseTotal: string | null;
  /** True si baseTotal sale de convertir otras monedas (es aproximado). */
  baseTotalIsApprox: boolean;
};

export function describeAmounts(
  amounts: CurrencyAmounts,
  rates: ExchangeRates | null | undefined,
  baseCurrency: string | null,
  separator = ' + '
): AmountsDisplay {
  const base = baseCurrency?.trim().toUpperCase() ?? '';
  const currencies = Object.keys(amounts).sort((a, b) =>
    a === base ? -1 : b === base ? 1 : a.localeCompare(b)
  );
  if (currencies.length === 0) {
    const zero = base ? formatMoney(0, base) : '—';
    return { text: zero, note: null, baseTotal: base ? zero : null, baseTotalIsApprox: false };
  }

  const text = currencies.map((c) => formatMoney(amounts[c], c)).join(separator);
  const onlyBase = currencies.length === 1 && currencies[0] === base;
  if (!base || onlyBase) {
    return { text, note: null, baseTotal: onlyBase ? text : null, baseTotalIsApprox: false };
  }

  const conversion = convertToBase(amounts, rates ?? null, base);
  if (conversion.staleRates) {
    return {
      text,
      note: `Las tasas de cambio eran para otra moneda base. Actualízalas en Ajustes para ver el total en ${base}.`,
      baseTotal: null,
      baseTotalIsApprox: false,
    };
  }
  if (conversion.missing.length > 0) {
    return {
      text,
      note: `Falta la tasa de ${conversion.missing.join(', ')} en Ajustes para ver el total en ${base}.`,
      baseTotal: null,
      baseTotalIsApprox: false,
    };
  }
  return { text, note: null, baseTotal: formatMoney(conversion.total, base), baseTotalIsApprox: true };
}

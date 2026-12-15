import { convertToBase, type CurrencyAmounts, type ExchangeRates } from '@turnos/core';

import { formatMoney } from './money';

/**
 * Presentación de montos por moneda (F9). Los montos reales nunca se convierten; el total en la
 * moneda base es aproximado y se arma con las tasas de Ajustes. Módulo puro, sin React Native.
 */
export type AmountsDisplay = {
  /** Montos reales, uno por moneda (la base primero): "$20,00 USD + $50.000 COP". */
  text: string;
  /** "≈ $130.000 COP" cuando hay más de una moneda y todas se pudieron convertir; si no, null. */
  approx: string | null;
  /** Aviso cuando falta alguna tasa o las tasas son de otra moneda base; si no, null. */
  note: string | null;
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
    return { text: base ? formatMoney(0, base) : '—', approx: null, note: null };
  }

  const text = currencies.map((c) => formatMoney(amounts[c], c)).join(separator);
  const onlyBase = currencies.length === 1 && currencies[0] === base;
  if (!base || onlyBase) return { text, approx: null, note: null };

  const conversion = convertToBase(amounts, rates ?? null, base);
  if (conversion.staleRates) {
    return {
      text,
      approx: null,
      note: `Las tasas de cambio eran para otra moneda base. Actualízalas en Ajustes para ver el total en ${base}.`,
    };
  }
  if (conversion.missing.length > 0) {
    return {
      text,
      approx: null,
      note: `Falta la tasa de ${conversion.missing.join(', ')} en Ajustes para ver el total en ${base}.`,
    };
  }
  return { text, approx: `≈ ${formatMoney(conversion.total, base)}`, note: null };
}

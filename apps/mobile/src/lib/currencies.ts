import { CURRENCY_ENTRIES } from './localeData.generated';

/**
 * Monedas ISO 4217 vigentes con nombre en español. La lista es estática y se
 * regenera con scripts/generate-locale-data.mjs. Las monedas más probables
 * (Latinoamérica, USD y EUR) van primero.
 */
export type CurrencyOption = {
  /** Código ISO 4217 de 3 letras en mayúsculas. */
  code: string;
  /** Nombre legible en español neutro. */
  name: string;
};

export const CURRENCIES: CurrencyOption[] = CURRENCY_ENTRIES.map(([code, name]) => ({
  code,
  name,
}));

/** Devuelve la moneda si su código está en la lista. */
export function findCurrency(code: string): CurrencyOption | undefined {
  const normalized = code.trim().toUpperCase();
  return CURRENCIES.find((currency) => currency.code === normalized);
}

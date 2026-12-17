/**
 * Montos por moneda y conversión SOLO VISUAL a la moneda base (decisión F9, 2026-12-15).
 *
 * Cada cobro conserva su monto y su moneda reales; nada de lo que se guarda se convierte. Para
 * mostrar un total en la moneda base se usan las tasas que el dueño carga en Ajustes
 * (business_config.exchange_rates, migración 00028). Una moneda sin tasa no se convierte ni se
 * cuenta como 0: se informa en `missing` para que la UI lo muestre.
 */

/** Montos enteros en unidad mínima, indexados por código ISO de moneda. */
export type CurrencyAmounts = Record<string, number>;

/** Escala de las tasas: millonésimas de la moneda base por 1 unidad de la otra moneda. */
export const RATE_SCALE = 1_000_000;

/** Tasas cargadas por el dueño, con la moneda base a la que se refieren. */
export type ExchangeRates = {
  base: string;
  /** Tasa entera en millonésimas: 4000000000 = 1 unidad vale 4000 de la base. */
  rates: Record<string, number>;
};

const ISO_CURRENCY = /^[A-Z]{3}$/;

/** Monedas que el negocio acepta además de la base (cada una con su tasa). */
export const MAX_EXTRA_CURRENCIES = 3;

function isValidRate(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function compact(amounts: CurrencyAmounts): CurrencyAmounts {
  const result: CurrencyAmounts = {};
  for (const [currency, amount] of Object.entries(amounts)) {
    if (amount !== 0) result[currency] = amount;
  }
  return result;
}

/** Suma dos conjuntos de montos por moneda. Las monedas que quedan en 0 se quitan. */
export function addAmounts(a: CurrencyAmounts, b: CurrencyAmounts): CurrencyAmounts {
  const result: CurrencyAmounts = { ...a };
  for (const [currency, amount] of Object.entries(b)) {
    result[currency] = (result[currency] ?? 0) + amount;
  }
  return compact(result);
}

/**
 * Monedas con algún monto distinto de 0 en la lista, más la base: la base primero y el resto en
 * orden alfabético. Son las opciones de los chips "Total en {base}" / "Solo {moneda}".
 */
export function currenciesOf(amounts: CurrencyAmounts[], baseCurrency: string): string[] {
  const base = baseCurrency.trim().toUpperCase();
  const found = new Set<string>();
  for (const entry of amounts) {
    for (const [currency, amount] of Object.entries(entry)) {
      if (amount !== 0) found.add(currency.trim().toUpperCase());
    }
  }
  found.delete(base);
  return [...(base ? [base] : []), ...[...found].sort()];
}

/** Resta `b` de `a` por moneda. Las monedas que quedan en 0 se quitan. */
export function subtractAmounts(a: CurrencyAmounts, b: CurrencyAmounts): CurrencyAmounts {
  const negated: CurrencyAmounts = {};
  for (const [currency, amount] of Object.entries(b)) negated[currency] = -amount;
  return addAmounts(a, negated);
}

/** Lo cobrado agrupado por la moneda real de cada pago. Ignora pagos anulados. */
export function sumCollectedByCurrency(
  payments: { amount: number; currency: string; is_deleted?: boolean }[]
): CurrencyAmounts {
  return payments.reduce<CurrencyAmounts>((totals, payment) => {
    if (payment.is_deleted) return totals;
    return addAmounts(totals, { [payment.currency.trim().toUpperCase()]: payment.amount });
  }, {});
}

/**
 * Lee el texto de business_config.exchange_rates (`{"base":"COP","rates":{"USD":4000000000}}`).
 * Devuelve null si no hay tasas cargadas o el texto no es válido. Descarta las tasas que no sean
 * enteros positivos: mejor no convertir que convertir mal.
 */
export function parseExchangeRates(raw: string | null | undefined): ExchangeRates | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { base, rates } = parsed as { base?: unknown; rates?: unknown };
  if (typeof base !== 'string' || !ISO_CURRENCY.test(base)) return null;
  if (typeof rates !== 'object' || rates === null) return null;

  const clean: Record<string, number> = {};
  for (const [currency, value] of Object.entries(rates as Record<string, unknown>)) {
    if (ISO_CURRENCY.test(currency) && isValidRate(value)) clean[currency] = value;
  }
  return { base, rates: clean };
}

/** amount × rate / RATE_SCALE en BigInt, redondeando a la unidad más cercana (mitades lejos de 0). */
function convertAmount(amount: number, rate: number): number {
  const product = BigInt(amount) * BigInt(rate);
  const scale = BigInt(RATE_SCALE);
  const negative = product < BigInt(0);
  const magnitude = negative ? -product : product;
  const rounded = (magnitude + scale / BigInt(2)) / scale;
  return Number(negative ? -rounded : rounded);
}

export type BaseConversion = {
  /** Total aproximado en la moneda base: base tal cual + monedas con tasa convertidas. */
  total: number;
  /** Monedas que no se pudieron convertir (sin tasa, o tasas viejas). No están en `total`. */
  missing: string[];
  /** True si las tasas se cargaron para otra moneda base: hay que revisarlas. */
  staleRates: boolean;
};

/**
 * Convierte, solo para mostrar, montos por moneda a la moneda base del negocio. Si las tasas
 * se cargaron con otra moneda base (el dueño la cambió), ninguna se usa y se marca staleRates.
 */
export function convertToBase(
  amounts: CurrencyAmounts,
  rates: ExchangeRates | null,
  baseCurrency: string
): BaseConversion {
  const base = baseCurrency.trim().toUpperCase();
  const staleRates = rates !== null && rates.base !== base;
  const usable = rates && !staleRates ? rates.rates : {};

  let total = 0;
  const missing: string[] = [];
  for (const [currency, amount] of Object.entries(amounts)) {
    if (currency === base) {
      total += amount;
    } else if (usable[currency]) {
      total += convertAmount(amount, usable[currency]);
    } else if (amount !== 0) {
      missing.push(currency);
    }
  }
  return { total, missing: missing.sort(), staleRates };
}

/**
 * Pesos comparables de varios precios (p. ej., los servicios de un turno) para repartir un
 * cobro en proporción. Si todos están en la misma moneda se usan tal cual; si se mezclan, se
 * convierten a la moneda base. Si falta alguna tasa, se usan los montos tal cual: es el mejor
 * reparto posible sin inventar una tasa.
 */
export function comparablePriceWeights(
  prices: { amount: number; currency: string }[],
  rates: ExchangeRates | null,
  baseCurrency: string
): number[] {
  const raw = prices.map((p) => p.amount);
  if (new Set(prices.map((p) => p.currency.trim().toUpperCase())).size <= 1) return raw;

  const converted = prices.map((p) => convertToBase({ [p.currency.trim().toUpperCase()]: p.amount }, rates, baseCurrency));
  if (converted.some((c) => c.missing.length > 0 || c.staleRates)) return raw;
  return converted.map((c) => c.total);
}

/**
 * Monedas que acepta el negocio: la base primero y después las que tienen tasa, en orden
 * alfabético. Son las que se ofrecen para el precio de un servicio y para un cobro.
 * Si las tasas se cargaron con otra base (el dueño la cambió), se conservan sus monedas y la base
 * anterior pasa a la lista: solo hay que volver a cargar sus tasas.
 */
export function acceptedCurrencies(baseCurrency: string, rates: ExchangeRates | null): string[] {
  const base = baseCurrency.trim().toUpperCase();
  const extras = new Set<string>(rates ? Object.keys(rates.rates) : []);
  if (rates && rates.base !== base) extras.add(rates.base);
  extras.delete(base);
  const sorted = [...extras].filter((c) => ISO_CURRENCY.test(c)).sort();
  return base ? [base, ...sorted] : sorted;
}

/**
 * Valida tasas antes de guardarlas: las reglas de la RPC set_exchange_rates más el límite de
 * monedas aceptadas (MAX_EXTRA_CURRENCIES), que se aplica solo en la app.
 */
export function validateExchangeRates(rates: Record<string, number>, baseCurrency: string): string[] {
  const base = baseCurrency.trim().toUpperCase();
  const errors: string[] = [];
  if (Object.keys(rates).length > MAX_EXTRA_CURRENCIES) {
    errors.push(`Puedes aceptar hasta ${MAX_EXTRA_CURRENCIES} monedas además de la base`);
  }
  for (const [currency, value] of Object.entries(rates)) {
    if (!ISO_CURRENCY.test(currency)) {
      errors.push(`"${currency}" no es un código de moneda de tres letras`);
    } else if (currency === base) {
      errors.push(`${currency} es la moneda base: no necesita tasa`);
    } else if (!isValidRate(value)) {
      errors.push(`La tasa de ${currency} debe ser mayor a 0`);
    }
  }
  return errors;
}

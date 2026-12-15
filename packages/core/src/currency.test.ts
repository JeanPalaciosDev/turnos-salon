import { describe, it, expect } from 'vitest';
import {
  RATE_SCALE,
  addAmounts,
  convertToBase,
  parseExchangeRates,
  subtractAmounts,
  sumCollectedByCurrency,
  validateExchangeRates,
} from './currency';

describe('sumCollectedByCurrency', () => {
  it('agrupa lo cobrado por la moneda real de cada pago', () => {
    expect(
      sumCollectedByCurrency([
        { amount: 5000, currency: 'COP' },
        { amount: 2000, currency: 'usd' },
        { amount: 1000, currency: 'COP' },
      ])
    ).toEqual({ COP: 6000, USD: 2000 });
  });

  it('ignora pagos anulados y devuelve vacío sin pagos', () => {
    expect(sumCollectedByCurrency([{ amount: 5000, currency: 'COP', is_deleted: true }])).toEqual({});
    expect(sumCollectedByCurrency([])).toEqual({});
  });
});

describe('addAmounts / subtractAmounts', () => {
  it('suman y restan por moneda y quitan las que quedan en cero', () => {
    expect(addAmounts({ COP: 100 }, { COP: 50, USD: 10 })).toEqual({ COP: 150, USD: 10 });
    expect(subtractAmounts({ COP: 100, USD: 10 }, { USD: 10 })).toEqual({ COP: 100 });
  });
});

describe('parseExchangeRates', () => {
  it('lee el JSON guardado en business_config', () => {
    expect(parseExchangeRates('{"base":"COP","rates":{"USD":4000000000}}')).toEqual({
      base: 'COP',
      rates: { USD: 4000000000 },
    });
  });

  it('devuelve null si no hay tasas o el texto es inválido', () => {
    expect(parseExchangeRates('{}')).toBeNull();
    expect(parseExchangeRates('')).toBeNull();
    expect(parseExchangeRates(null)).toBeNull();
    expect(parseExchangeRates('no es json')).toBeNull();
  });

  it('descarta tasas no enteras o no positivas', () => {
    expect(parseExchangeRates('{"base":"COP","rates":{"USD":1.5,"EUR":0,"BRL":800000000}}')).toEqual({
      base: 'COP',
      rates: { BRL: 800000000 },
    });
  });
});

describe('convertToBase', () => {
  const rates = { base: 'COP', rates: { USD: 4000 * RATE_SCALE } };

  it('la moneda base se suma tal cual y las demás se convierten con la tasa', () => {
    // 20,00 USD a 4000 COP = 80.000,00 COP.
    expect(convertToBase({ COP: 500000, USD: 2000 }, rates, 'COP')).toEqual({
      total: 500000 + 8000000,
      missing: [],
      staleRates: false,
    });
  });

  it('una moneda sin tasa no se convierte ni cuenta como 0: se informa', () => {
    expect(convertToBase({ COP: 100, EUR: 500 }, rates, 'COP')).toEqual({
      total: 100,
      missing: ['EUR'],
      staleRates: false,
    });
  });

  it('tasas cargadas para otra moneda base se consideran viejas', () => {
    expect(convertToBase({ ARS: 100, USD: 500 }, rates, 'ARS')).toEqual({
      total: 100,
      missing: ['USD'],
      staleRates: true,
    });
  });

  it('redondea a la unidad mínima y no pierde precisión con montos grandes', () => {
    const big = { base: 'COP', rates: { USD: 4123456789 } };
    // 1.000.000,00 USD × 4123,456789 = 4.123.456.789,00 COP.
    expect(convertToBase({ USD: 100000000 }, big, 'COP').total).toBe(412345678900);
    // 0,01 USD × 0,5 = 0,005 → 0,01 (redondeo a la unidad más cercana, mitades hacia arriba).
    expect(convertToBase({ USD: 1 }, { base: 'COP', rates: { USD: 500000 } }, 'COP').total).toBe(1);
  });

  it('convierte montos negativos (neto) con el mismo redondeo simétrico', () => {
    expect(convertToBase({ USD: -2000 }, rates, 'COP').total).toBe(-8000000);
  });
});

describe('validateExchangeRates', () => {
  it('acepta tasas enteras positivas de monedas distintas a la base', () => {
    expect(validateExchangeRates({ USD: 4000 * RATE_SCALE }, 'COP')).toEqual([]);
  });

  it('rechaza la moneda base, códigos inválidos y tasas no válidas', () => {
    expect(validateExchangeRates({ COP: 1 }, 'COP')).toHaveLength(1);
    expect(validateExchangeRates({ usd: 1 }, 'COP')).toHaveLength(1);
    expect(validateExchangeRates({ USD: 0 }, 'COP')).toHaveLength(1);
    expect(validateExchangeRates({ USD: 1.5 }, 'COP')).toHaveLength(1);
  });
});

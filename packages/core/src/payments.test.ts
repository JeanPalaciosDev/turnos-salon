import { describe, it, expect } from 'vitest';
import { validatePayment } from './payments';

describe('validatePayment', () => {
  it('acepta un pago en la moneda base sin tipo de cambio', () => {
    expect(
      validatePayment({ amount: 4500, method: 'cash', currency: 'ARS' })
    ).toEqual([]);
  });

  it('rechaza monto no entero, cero o negativo', () => {
    expect(
      validatePayment({ amount: 0, method: 'cash', currency: 'ARS' })
    ).toContain('El monto debe ser un entero mayor a 0 en la unidad mínima');
    expect(
      validatePayment({ amount: -100, method: 'cash', currency: 'ARS' })
    ).toContain('El monto debe ser un entero mayor a 0 en la unidad mínima');
    expect(
      validatePayment({ amount: 45.5, method: 'cash', currency: 'ARS' })
    ).toContain('El monto debe ser un entero mayor a 0 en la unidad mínima');
  });

  it('rechaza monto ausente', () => {
    expect(validatePayment({ method: 'cash', currency: 'ARS' })).toContain(
      'El monto debe ser un entero mayor a 0 en la unidad mínima'
    );
  });

  it('rechaza método inválido o ausente', () => {
    expect(
      validatePayment({ amount: 4500, method: 'crypto', currency: 'ARS' })
    ).toContain('El método de pago debe ser efectivo, tarjeta, transferencia u otro');
    expect(validatePayment({ amount: 4500, currency: 'ARS' })).toContain(
      'El método de pago debe ser efectivo, tarjeta, transferencia u otro'
    );
  });

  it('acepta los cuatro métodos válidos', () => {
    for (const method of ['cash', 'card', 'transfer', 'other'] as const) {
      expect(validatePayment({ amount: 4500, method, currency: 'ARS' })).toEqual([]);
    }
  });

  it('rechaza moneda con formato no ISO de 3 letras', () => {
    expect(
      validatePayment({ amount: 4500, method: 'cash', currency: 'PES' })
    ).toEqual([]);
    expect(
      validatePayment({ amount: 4500, method: 'cash', currency: 'US' })
    ).toContain('La moneda debe usar un código ISO de tres letras, por ejemplo ARS');
  });

  // F9 (2026-12-15): el cobro se guarda en su moneda real; no pide tipo de cambio.
  it('acepta un pago en otra moneda sin tipo de cambio', () => {
    expect(validatePayment({ amount: 4500, method: 'card', currency: 'USD' })).toEqual([]);
  });
});

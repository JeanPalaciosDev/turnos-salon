import type { PaymentMethod } from './types';

const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'card', 'transfer', 'other'];

/**
 * Datos intrínsecos de un pago a validar: monto entero en unidad mínima, moneda real del
 * cobro y método. F9 (2026-12-15): el cobro ya no lleva tipo de cambio; se guarda en la
 * moneda en que se cobró y la conversión a la base es solo visual (ver currency.ts).
 */
export type PaymentInput = {
  amount?: number;
  currency?: string;
  method?: string;
};

/**
 * Valida un pago de forma INTRÍNSECA: no cruza contra el precio del turno ni
 * contra otros pagos. Un turno puede tener cero pagos y los pagos no cuadran
 * contra ningún total. Reglas: monto entero > 0 (unidad mínima), método válido
 * y moneda ISO de 3 letras (puede ser distinta a la base).
 */
export function validatePayment(data: PaymentInput): string[] {
  const errors: string[] = [];

  if (data.amount == null || !Number.isSafeInteger(data.amount) || data.amount <= 0) {
    errors.push('El monto debe ser un entero mayor a 0 en la unidad mínima');
  }

  if (!data.method || !PAYMENT_METHODS.includes(data.method as PaymentMethod)) {
    errors.push('El método de pago debe ser efectivo, tarjeta, transferencia u otro');
  }

  const currency = data.currency?.trim().toUpperCase();
  if (!currency || !/^[A-Z]{3}$/.test(currency)) {
    errors.push('La moneda debe usar un código ISO de tres letras, por ejemplo ARS');
  }

  return errors;
}

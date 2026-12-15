import { RATE_SCALE } from '@turnos/core';

/**
 * Entrada y presentación de tasas de cambio (F9). La tasa se guarda como entero en millonésimas
 * de la moneda base por 1 unidad de la otra moneda (RATE_SCALE): "4.000" → 4000000000.
 * Módulo puro, sin React Native.
 */

/**
 * Convierte lo tecleado a millonésimas. Acepta formato español ("4.000", "4.000,25", "0,92") y
 * decimal con punto ("0.92"). Hasta 6 decimales. Devuelve NaN si no es un número positivo
 * válido. Opera sobre el texto (sin flotantes) para no perder precisión.
 */
export function parseRateInput(input: string): number {
  let normalized = input.replace(/\s/g, '');
  if (normalized.includes(',')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '');
  }
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(normalized);
  if (!match) return NaN;
  const [, whole, decimals = ''] = match;
  const micro = BigInt(whole) * BigInt(RATE_SCALE) + BigInt(decimals.padEnd(6, '0'));
  if (micro <= BigInt(0) || micro > BigInt(Number.MAX_SAFE_INTEGER)) return NaN;
  return Number(micro);
}

/** Millonésimas a texto en español: 4000000000 → "4.000", 1085000 → "1,085". */
export function formatRate(micro: number): string {
  const whole = Math.floor(micro / RATE_SCALE);
  const decimals = String(micro % RATE_SCALE).padStart(6, '0').replace(/0+$/, '');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimals ? `${grouped},${decimals}` : grouped;
}

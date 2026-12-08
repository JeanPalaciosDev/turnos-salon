/**
 * Formateo de dinero para presentación. Los montos se almacenan como ENTEROS en
 * la unidad mínima (4500 = $45,00); el símbolo y los decimales son solo render.
 * Módulo puro, sin dependencias de React Native.
 */

/**
 * Convierte un entero en unidad mínima a texto con separador de miles, dos
 * decimales y el código de moneda: formatMoney(4500, 'ARS') -> "$45,00 ARS",
 * formatMoney(1000000, 'ARS') -> "$10.000,00 ARS". Convención del español
 * neutro: punto para los miles y coma para los decimales.
 *
 * La agrupación se hace a mano en lugar de con toLocaleString: en Hermes sin
 * ICU completo, toLocaleString('es') puede caer al formato en-US e invertir los
 * separadores ("10,000.00"), así que el resultado sería distinto en web y en
 * nativo.
 */
export function formatMoney(amountMinorUnits: number, currency: string): string {
  const isNegative = amountMinorUnits < 0;
  const [whole, decimals] = Math.abs(amountMinorUnits / 100).toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = isNegative ? '-' : '';

  // Sin centavos (.00) no se muestran decimales; con centavos, dos decimales.
  const cents = decimals === '00' ? '' : `,${decimals}`;
  return `${sign}$${grouped}${cents} ${currency.trim().toUpperCase()}`;
}

/**
 * Convierte lo tecleado a enteros en unidad mínima (4500 = $45,00). Acepta formato
 * español ("5.000,00", "45,5") y decimal con punto ("45.00"). Devuelve NaN si no es válido.
 */
export function parseMoneyInput(input: string): number {
  let normalized = input.replace(/\s/g, '');
  if (normalized.includes(',')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '');
  }
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value < 0) return NaN;
  return Math.round(value * 100);
}

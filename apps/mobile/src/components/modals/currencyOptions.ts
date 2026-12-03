import { CURRENCIES } from '../../lib/currencies';
import type { SelectOption } from './SelectModal';

/** Opciones del selector de moneda: código como etiqueta y nombre en español como subtítulo. */
export const CURRENCY_OPTIONS: SelectOption[] = CURRENCIES.map((c) => ({
  value: c.code,
  label: c.code,
  subtitle: c.name,
}));

/** Texto del campo selector de moneda, p. ej. "ARS — Peso argentino". */
export function currencyDisplay(code: string): string {
  const name = CURRENCY_OPTIONS.find((o) => o.value === code)?.subtitle;
  return name ? `${code} — ${name}` : code;
}

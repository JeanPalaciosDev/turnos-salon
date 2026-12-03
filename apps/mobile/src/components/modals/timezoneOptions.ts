import { TIMEZONES, findTimezone } from '../../lib/timezones';
import type { SelectOption } from './SelectModal';

/**
 * Opciones del selector de zona horaria: país y ciudad, con el identificador IANA.
 * No calcula el desfase por zona: crear un DateTime de Luxon por cada una de ~400 zonas
 * bloqueaba el teléfono la primera vez. Se construye una sola vez y se reutiliza.
 * ponytail: sin desfase UTC en la lista; si se necesita, calcularlo solo para la zona elegida.
 */
const TIMEZONE_OPTIONS: SelectOption[] = TIMEZONES.map((z) => ({
  value: z.id,
  label: z.label,
  subtitle: z.id,
  keywords: z.id.replace(/_/g, ' '),
}));

export function getTimezoneOptions(): SelectOption[] {
  return TIMEZONE_OPTIONS;
}

/** Etiqueta de una zona horaria desde la lista estática (barata); cae al identificador. */
export function timezoneDisplay(id: string): string {
  return findTimezone(id)?.label ?? id;
}

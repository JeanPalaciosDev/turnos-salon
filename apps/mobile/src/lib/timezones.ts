import { DateTime } from 'luxon';

import { TIMEZONE_ENTRIES } from './localeData.generated';

/**
 * Zonas horarias IANA canónicas (tzdb) con el país en español. La lista es
 * estática y se regenera con scripts/generate-locale-data.mjs: Intl.supportedValuesOf
 * no es confiable en Hermes. Las zonas más probables (Latinoamérica y España) van primero.
 */
export type TimezoneOption = {
  /** Identificador IANA válido. */
  id: string;
  /** Etiqueta legible, p. ej. "Argentina (Buenos Aires)". */
  label: string;
};

export const TIMEZONES: TimezoneOption[] = TIMEZONE_ENTRIES.map(([id, country, city]) => ({
  id,
  label: `${country} (${city})`,
}));

/** Devuelve la zona horaria si su identificador está en la lista. */
export function findTimezone(id: string): TimezoneOption | undefined {
  const normalized = id.trim();
  return TIMEZONES.find((timezone) => timezone.id === normalized);
}

/** Desfase actual de la zona respecto a UTC, p. ej. "UTC-03:00". Vacío si la zona no se resuelve. */
export function formatUtcOffset(id: string): string {
  const zoned = DateTime.now().setZone(id);
  if (!zoned.isValid) return '';
  const minutes = zoned.offset;
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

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

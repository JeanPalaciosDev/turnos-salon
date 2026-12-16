import { DateTime } from 'luxon';

/**
 * Helpers de fecha y hora resueltos en la zona horaria del negocio
 * (business_config.timezone), no en la del dispositivo. Módulo puro: recibe la
 * zona como parámetro y no accede a la base ni a React. Quien lo llama lee la
 * zona del negocio y la pasa; sin zona, cae a la del dispositivo (comportamiento
 * previo) para no romper antes de que el primer pull traiga business_config.
 *
 * Luxon resuelve zonas IANA (America/Mexico_City, etc.) de forma fiable, a
 * diferencia de Intl en Hermes/SDK 52.
 */

function at(timeZone?: string): DateTime {
  const now = DateTime.now();
  return timeZone ? now.setZone(timeZone) : now;
}

/** Fecha de "hoy" en la zona del negocio, en ISO "YYYY-MM-DD". */
export function todayIso(timeZone?: string): string {
  return at(timeZone).toFormat('yyyy-LL-dd');
}

/** Hora actual en la zona del negocio, en "HH:mm" (24h). */
export function nowHm(timeZone?: string): string {
  return at(timeZone).toFormat('HH:mm');
}

/** Índice del día de la semana en la zona del negocio: 0 = domingo, 6 = sábado. */
export function weekdayIndex(timeZone?: string): number {
  return at(timeZone).weekday % 7;
}

/** ISO "YYYY-MM-DD" a Date local a medianoche (por componentes, sin pasar por UTC). */
export function isoToDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * "Hoy" del negocio como Date local a medianoche. Usar en lugar de `new Date()` para todo lo
 * que dependa del día (semana visible, marca de hoy): cerca de medianoche, o con el teléfono en
 * otra zona, la fecha del dispositivo y la del negocio no coinciden (F11).
 */
export function todayDate(timeZone?: string): Date {
  return isoToDate(todayIso(timeZone));
}

/** Convierte un Date local a ISO "YYYY-MM-DD" por sus componentes de calendario. */
export function dateToIso(date: Date): string {
  return DateTime.fromJSDate(date).toFormat('yyyy-LL-dd');
}

/** Domingo de la semana que contiene `date`, como Date a medianoche local. */
export function startOfWeek(date: Date): Date {
  const dt = DateTime.fromJSDate(date).startOf('day');
  return dt.minus({ days: dt.weekday % 7 }).toJSDate();
}

/** Suma `days` días a `date`, devolviendo un Date a medianoche local. */
export function addDays(date: Date, days: number): Date {
  return DateTime.fromJSDate(date).startOf('day').plus({ days }).toJSDate();
}

/** Primer día del mes actual en la zona del negocio, en ISO "YYYY-MM-DD". */
export function startOfMonthIso(timeZone?: string): string {
  return at(timeZone).startOf('month').toFormat('yyyy-LL-dd');
}

/** Último día del mes actual en la zona del negocio, en ISO "YYYY-MM-DD". */
export function endOfMonthIso(timeZone?: string): string {
  return at(timeZone).endOf('month').toFormat('yyyy-LL-dd');
}

/**
 * Formatea una fecha ISO "YYYY-MM-DD" en texto largo en español, p. ej.
 * "Viernes 20 de noviembre". Evita mostrar la fecha cruda en pantalla, que
 * choca con la voz cálida de design.md §8 y con el formato que ya usa la agenda.
 * Si la cadena no es una fecha válida, la devuelve tal cual.
 */
export function formatIsoDateLong(iso: string): string {
  const dt = DateTime.fromISO(iso).setLocale('es');
  if (!dt.isValid) return iso;
  const text = dt.toFormat("cccc d 'de' LLLL");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Nombre del mes actual capitalizado en la zona del negocio (es), p. ej. "Noviembre". */
export function monthLabel(timeZone?: string): string {
  const raw = at(timeZone).setLocale('es').toFormat('LLLL yyyy');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Nombres de los días por índice de `Date.getDay()` / `weekdayOf` (0 = domingo). */
export const WEEKDAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

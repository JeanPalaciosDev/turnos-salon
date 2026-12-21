/**
 * Un turno con al menos un servicio sin duración fija se guarda con fin = inicio (00033):
 * no tiene hora de fin. Se muestra solo el inicio.
 */
export function hasOpenEnd(startTime: string, endTime: string): boolean {
  return startTime === endTime;
}

/** "10:00–11:00", o solo "10:30" si el turno no tiene hora de fin. */
export function formatTimeRange(startTime: string, endTime: string, separator = '–'): string {
  return hasOpenEnd(startTime, endTime) ? startTime : `${startTime}${separator}${endTime}`;
}

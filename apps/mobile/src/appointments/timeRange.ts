/**
 * Un turno con al menos un servicio sin duración fija se guarda con fin = inicio (00033):
 * no tiene hora de fin. Se muestra solo el inicio.
 */
export function hasOpenEnd(startTime: string, endTime: string): boolean {
  return startTime === endTime;
}

/**
 * "10:00 AM – 11:00 AM", o solo "10:30 AM" si el turno no tiene hora de fin. `formatTime` viene de
 * `useFormatTime`.
 */
export function formatTimeRange(
  startTime: string,
  endTime: string,
  formatTime: (hm: string) => string,
): string {
  return hasOpenEnd(startTime, endTime)
    ? formatTime(startTime)
    : `${formatTime(startTime)} – ${formatTime(endTime)}`;
}

import { useCallback, useSyncExternalStore } from 'react';

import { formatTime, type HourFormat } from './clock';
import { secureStore } from './secureStore';

/**
 * Formato de hora elegido en Ajustes: 12 horas (AM/PM, por defecto) o 24 horas. Es una preferencia
 * del dispositivo, como el tema: no se sincroniza y cada persona elige la suya.
 */
const STORAGE_KEY = 'turnos_hour_format';

let current: HourFormat = '12h';
let userChanged = false;
const listeners = new Set<() => void>();

function apply(next: HourFormat): void {
  current = next;
  listeners.forEach((listener) => listener());
}

void secureStore
  .getItem(STORAGE_KEY)
  .then((saved) => {
    // Si ya se eligió otro formato mientras se leía el guardado, gana la elección.
    if (!userChanged && (saved === '12h' || saved === '24h')) apply(saved);
  })
  .catch(() => undefined);

export function setHourFormat(next: HourFormat): void {
  userChanged = true;
  apply(next);
  void secureStore.setItem(STORAGE_KEY, next).catch(() => undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getCurrent = () => current;

export function useHourFormat(): HourFormat {
  return useSyncExternalStore(subscribe, getCurrent, getCurrent);
}

/** Función que muestra una hora "HH:mm" en el formato elegido; cambia al cambiar la preferencia. */
export function useFormatTime(): (hm: string) => string {
  const format = useHourFormat();
  return useCallback((hm: string) => formatTime(hm, format), [format]);
}

import type { SecureKeyValueStore } from './secureStore';

/**
 * Implementación web: localStorage. NO es cifrado — es solo para desarrollo/
 * evaluación en el navegador. En dispositivo se usa expo-secure-store
 * (secureStore.native.ts), que sí usa el almacén seguro del sistema.
 */
const memoryFallback = new Map<string, string>();

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

export const secureStore: SecureKeyValueStore = {
  getItem: (key) =>
    Promise.resolve(
      hasLocalStorage() ? window.localStorage.getItem(key) : (memoryFallback.get(key) ?? null)
    ),
  setItem: (key, value) => {
    if (hasLocalStorage()) window.localStorage.setItem(key, value);
    else memoryFallback.set(key, value);
    return Promise.resolve();
  },
  removeItem: (key) => {
    if (hasLocalStorage()) window.localStorage.removeItem(key);
    else memoryFallback.delete(key);
    return Promise.resolve();
  },
};

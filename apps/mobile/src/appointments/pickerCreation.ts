import { useEffect, useRef, useState } from 'react';

/**
 * Aviso de "se creó un elemento" desde las pantallas de alta hacia el selector del turno que las
 * abrió (router.back() no devuelve datos). El selector sigue montado debajo del alta, así que
 * recibe el aviso en el momento. Desde los listados no hay ningún selector escuchando.
 */
type PickerKind = 'client' | 'worker' | 'service';

const listeners = new Set<(kind: PickerKind, id: string) => void>();

/** Lo llama la pantalla de alta después de guardar con éxito. */
export function announceCreated(kind: PickerKind, id: string) {
  listeners.forEach((listener) => listener(kind, id));
}

/**
 * Ids creados desde este selector mientras está abierto, el más reciente primero. `onCreated`
 * corre con cada uno, para dejarlo elegido.
 */
export function useCreatedInPicker(kind: PickerKind, onCreated: (id: string) => void): string[] {
  const [createdIds, setCreatedIds] = useState<string[]>([]);
  const callback = useRef(onCreated);
  useEffect(() => {
    callback.current = onCreated;
  });

  useEffect(() => {
    const listener = (createdKind: PickerKind, id: string) => {
      if (createdKind !== kind) return;
      setCreatedIds((prev) => [id, ...prev]);
      callback.current(id);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [kind]);

  return createdIds;
}

/** Pone primero lo recién creado, para que quede a la vista; el resto conserva su orden. */
export function createdFirst<T extends { id: string }>(items: T[], createdIds: string[]): T[] {
  const created = createdIds.flatMap((id) => items.filter((item) => item.id === id));
  return [...created, ...items.filter((item) => !createdIds.includes(item.id))];
}

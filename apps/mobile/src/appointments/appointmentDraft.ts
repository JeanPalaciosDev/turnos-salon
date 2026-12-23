import { useEffect, useState } from 'react';

import type { AppointmentFullDraft } from './appointmentRepository';

/**
 * Store del BORRADOR de turno en curso, compartido entre la pantalla de
 * Nuevo/Editar turno y los modales buscadores (pick-client, pick-worker,
 * pick-services, pick-date, pick-time). Expo Router no devuelve datos con
 * router.back(), así que los modales escriben acá y la pantalla de turno lee.
 *
 * Es estado de UI efímero (no persiste, no toca la base): se limpia al abrir
 * un turno nuevo. Un módulo singleton + suscripción simple alcanza; no hace
 * falta una librería de estado.
 */
export interface DraftLine {
  /** Identifica la fila en pantalla; no es el id de la base. */
  key: string;
  /** Fila existente en la base (solo al editar). */
  lineId?: string;
  serviceId: string;
  serviceName: string;
  workerId?: string;
  workerName?: string;
  /** Precio de referencia (del catálogo o el ya guardado); no se muestra en el formulario. */
  priceAmount: number;
  currency: string;
  /** Tiene cobros: no se puede quitar hasta anularlos. */
  hasPayments: boolean;
}

/** Servicio del catálogo elegido en el selector. */
export interface DraftServiceOption {
  id: string;
  name: string;
  priceAmount: number;
  currency: string;
}

interface DraftWorker {
  id: string;
  name: string;
}

export interface AppointmentDraftState {
  clientId?: string;
  clientName?: string;
  lines: DraftLine[];
  date?: string; // "YYYY-MM-DD"
  time?: string; // "HH:mm"
}

const EMPTY: AppointmentDraftState = { lines: [] };

let state: AppointmentDraftState = EMPTY;
let nextKey = 0;
const listeners = new Set<() => void>();

function set(next: AppointmentDraftState) {
  state = next;
  listeners.forEach((l) => l());
}

export function resetAppointmentDraft(initial?: Partial<AppointmentDraftState>) {
  set({ ...EMPTY, ...initial });
}

export function patchAppointmentDraft(patch: Partial<AppointmentDraftState>) {
  set({ ...state, ...patch });
}

export function getAppointmentDraft(): AppointmentDraftState {
  return state;
}

export function newDraftLine(line: Omit<DraftLine, 'key'>): DraftLine {
  nextKey += 1;
  return { ...line, key: String(nextKey) };
}

function setLines(lines: DraftLine[]) {
  patchAppointmentDraft({ lines });
}

/**
 * Líneas sin las que se quitan (las que tienen cobros se quedan). Si se quita una parte de un
 * servicio repartido, su precio vuelve a la otra: si no, quedaría a la mitad sin que se note.
 */
function withoutLines(isRemoved: (line: DraftLine) => boolean): DraftLine[] {
  const removed = state.lines.filter((line) => isRemoved(line) && !line.hasPayments);
  return state.lines
    .filter((line) => !removed.includes(line))
    .map((line) => ({
      ...line,
      priceAmount: removed
        .filter((part) => part.serviceId === line.serviceId)
        .reduce((total, part) => total + part.priceAmount, line.priceAmount),
    }));
}

export function removeDraftLine(key: string) {
  setLines(withoutLines((line) => line.key === key));
}

/** Quienes hacen las otras partes del mismo servicio, cuando está repartido. */
export function draftLinePartners(line: DraftLine): DraftWorker[] {
  return state.lines.flatMap((other) =>
    other.key !== line.key && other.serviceId === line.serviceId && other.workerId
      ? [{ id: other.workerId, name: other.workerName ?? '' }]
      : []
  );
}

/** Trabajador que se propone para un servicio nuevo: el del último servicio con trabajador. */
export function suggestedWorker(): Pick<DraftLine, 'workerId' | 'workerName'> {
  const { workerId, workerName } = state.lines.filter((line) => line.workerId).at(-1) ?? {};
  return { workerId, workerName };
}

/**
 * Deja en el turno los servicios elegidos en el selector: conserva las líneas que siguen (y las que
 * tienen cobros), quita las demás y agrega las nuevas con el trabajador propuesto, si hace ese
 * servicio.
 */
export function setDraftServices(services: DraftServiceOption[], doesService: (id: string) => boolean) {
  const chosen = new Set(services.map((s) => s.id));
  const present = new Set(state.lines.map((line) => line.serviceId));
  const worker = suggestedWorker();
  setLines([
    ...withoutLines((line) => !chosen.has(line.serviceId)),
    ...services
      .filter((s) => !present.has(s.id))
      .map((s) =>
        newDraftLine({
          serviceId: s.id,
          serviceName: s.name,
          ...(doesService(s.id) ? worker : {}),
          priceAmount: s.priceAmount,
          currency: s.currency,
          hasPayments: false,
        })
      ),
  ]);
}

/**
 * Asigna quién hace un servicio. La primera elección del turno vale para todos los servicios: si
 * una sola persona hace todo, basta con elegirla una vez.
 */
export function setDraftLineWorker(key: string, worker: DraftWorker) {
  const isFirstChoice = state.lines.every((line) => !line.workerId);
  setLines(
    state.lines.map((line) =>
      isFirstChoice || line.key === key
        ? { ...line, workerId: worker.id, workerName: worker.name }
        : line
    )
  );
}

/**
 * Reparte un servicio con otra persona: agrega debajo el mismo servicio, sin trabajador todavía, y
 * divide a la mitad el precio de referencia. Devuelve la clave de la línea nueva.
 */
export function shareDraftLine(key: string): string | null {
  const line = state.lines.find((l) => l.key === key);
  if (!line) return null;
  const half = Math.floor(line.priceAmount / 2);
  const other = newDraftLine({
    ...line,
    lineId: undefined,
    workerId: undefined,
    workerName: undefined,
    hasPayments: false,
    priceAmount: half,
  });
  setLines(
    state.lines.flatMap((l) =>
      l.key === key ? [{ ...l, priceAmount: l.priceAmount - half }, other] : [l]
    )
  );
  return other.key;
}

/** Hook que re-renderiza el componente cuando cambia el borrador. */
export function useAppointmentDraft(): AppointmentDraftState {
  const [, force] = useState(0);
  useEffect(() => {
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return state;
}

/** Convierte el borrador al formato del repositorio (los campos faltantes los rechaza la validación). */
export function draftToAppointment(draft: AppointmentDraftState): AppointmentFullDraft {
  return {
    date: draft.date ?? '',
    startTime: draft.time ?? '',
    lines: draft.lines.map((line) => ({
      id: line.lineId,
      serviceId: line.serviceId,
      workerId: line.workerId ?? '',
      priceAmount: line.priceAmount,
      priceCurrency: line.currency,
    })),
    clientId: draft.clientId ?? '',
  };
}

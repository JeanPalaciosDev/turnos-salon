import { Q } from '@nozbe/watermelondb';
import { hasUnsyncedChanges, synchronize } from '@nozbe/watermelondb/sync';

import { database } from './database';

const TABLE_NAMES = [
  'business_config',
  'user_profiles',
  'services',
  'workers',
  'clients',
  'appointments',
  'appointment_services',
  'payments',
  'worker_service_commissions',
  'day_closings',
  'day_closing_lines',
] as const;

type TableName = (typeof TABLE_NAMES)[number];
type RawRecord = Record<string, string | number | boolean | null>;
type CollectionChanges = {
  created: RawRecord[];
  updated: RawRecord[];
  deleted: string[];
};
type SyncChanges = Partial<Record<TableName, CollectionChanges>>;

type SyncResponse = {
  changes: SyncChanges;
  timestamp: number;
};

export type SyncConfiguration = {
  endpoint: string;
  /**
   * Devuelve un access token vigente en cada request (no uno guardado al iniciar el sync).
   * Con `forceRefresh` debe renovar la sesión: se usa al recibir un 401.
   */
  getAccessToken: (forceRefresh: boolean) => Promise<string>;
};

/** El servidor rechazó el token y no se pudo renovar la sesión. */
export class SyncSessionExpiredError extends Error {
  constructor() {
    super('Tu sesión venció. Vuelve a iniciar sesión; tus cambios siguen guardados en este teléfono.');
    this.name = 'SyncSessionExpiredError';
  }
}

/** Otro teléfono cerró antes ese día (00030, D6): el servidor rechazó el cierre local. */
class DayAlreadyClosedError extends Error {
  constructor(readonly date: string) {
    super(`El día ${date} ya estaba cerrado en el servidor.`);
    this.name = 'DayAlreadyClosedError';
  }
}

let currentSync: Promise<void> | null = null;
let queuedSync: Promise<void> | null = null;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseChanges(value: unknown): SyncChanges {
  if (!isObject(value)) {
    throw new Error('El servidor devolvió un objeto de cambios inválido.');
  }

  for (const [table, collection] of Object.entries(value)) {
    if (!TABLE_NAMES.includes(table as TableName) || !isObject(collection)) {
      throw new Error('El servidor devolvió una colección de sincronización inválida.');
    }

    for (const bucket of ['created', 'updated', 'deleted'] as const) {
      if (!Array.isArray(collection[bucket])) {
        throw new Error('El servidor devolvió cambios de sincronización inválidos.');
      }
    }
  }

  return value;
}

/**
 * Mueve las filas remotas de `created` a `updated`. El servidor manda el primer
 * pull completo como `created`; con `sendCreatedAsUpdated` WatermelonDB aplica
 * `updated` como alta si la fila no existe, así que el resultado es el mismo.
 */
function mergeCreatedIntoUpdated(changes: SyncChanges): SyncChanges {
  const merged: SyncChanges = {};
  for (const [table, collection] of Object.entries(changes) as [TableName, CollectionChanges][]) {
    merged[table] = {
      created: [],
      updated: [...collection.created, ...collection.updated],
      deleted: collection.deleted,
    };
  }
  return merged;
}

const SYNC_REQUEST_TIMEOUT_MS = 15000;

async function postJson<T>(
  configuration: SyncConfiguration,
  payload: Record<string, unknown>
): Promise<T> {
  const response = await sendJson(configuration, payload, await configuration.getAccessToken(false));

  if (response.status === 401) {
    // El token pudo vencer mientras la app estaba en segundo plano: se renueva una vez y se reintenta.
    let freshToken: string;
    try {
      freshToken = await configuration.getAccessToken(true);
    } catch (error) {
      if (error instanceof SyncSessionExpiredError) throw error;
      throw new Error('Sin conexión con el servidor. Los cambios se enviarán cuando haya red.');
    }
    const retried = await sendJson(configuration, payload, freshToken);
    if (retried.status === 401) throw new SyncSessionExpiredError();
    return readJson<T>(retried);
  }

  return readJson<T>(response);
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const message = await response.text();
    if (response.status === 409) {
      const date = dayAlreadyClosed(message);
      if (date) throw new DayAlreadyClosedError(date);
    }
    throw new Error(message || `La sincronización falló (${response.status}).`);
  }

  return (await response.json()) as T;
}

async function sendJson(
  configuration: SyncConfiguration,
  payload: Record<string, unknown>,
  accessToken: string
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(configuration.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch {
    throw new Error('Sin conexión con el servidor. Los cambios se enviarán cuando haya red.');
  } finally {
    clearTimeout(timer);
  }

  return response;
}

function dayAlreadyClosed(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { code?: unknown; date?: unknown };
    return parsed.code === 'DAY_ALREADY_CLOSED' && typeof parsed.date === 'string' ? parsed.date : null;
  } catch {
    return null;
  }
}

/**
 * Descarta el cierre local de un día que el servidor ya tiene cerrado por otro teléfono, con sus
 * líneas. Solo borra lo que nunca se sincronizó (`created`): el siguiente pull trae el cierre ganador.
 */
async function discardLocalDayClosing(date: string): Promise<void> {
  const closings = await database
    .get('day_closings')
    .query(Q.where('closing_date', date), Q.where('_status', 'created'))
    .fetch();
  if (closings.length === 0) return;
  const lines = await database
    .get('day_closing_lines')
    .query(Q.where('closing_id', Q.oneOf(closings.map((c) => c.id))), Q.where('_status', 'created'))
    .fetch();
  await database.write(() =>
    database.batch(...[...closings, ...lines].map((record) => record.prepareDestroyPermanently()))
  );
}

/**
 * Indica si la base local tiene altas, cambios o borrados que aún no se enviaron al
 * servidor. Se usa antes de cerrar sesión: el reinicio de la base los perdería.
 */
export function hasPendingLocalChanges(): Promise<boolean> {
  return hasUnsyncedChanges({ database });
}

/**
 * Sincroniza la base local con la Edge Function `sync` autenticada.
 * Nunca corren dos syncs a la vez sobre WatermelonDB. Si se pide uno mientras otro está en
 * curso, se encola UNA sola ejecución más: el sync en curso pudo leer los cambios locales antes
 * del guardado que lo pidió, y sin la cola ese cambio esperaría hasta el siguiente disparo.
 */
export function synchronizeWithServer(configuration: SyncConfiguration): Promise<void> {
  if (currentSync) {
    queuedSync ??= currentSync
      .catch(() => undefined)
      .then(() => {
        queuedSync = null;
        return synchronizeWithServer(configuration);
      });
    return queuedSync;
  }

  currentSync = runSync(configuration).finally(() => {
    currentSync = null;
  });

  return currentSync;
}

/** Cuántas veces se reintenta el sync tras descartar un cierre local ya cerrado en el servidor. */
const MAX_DAY_CONFLICT_RETRIES = 3;

function runSync(configuration: SyncConfiguration, attempt = 0): Promise<void> {
  return synchronize({
    database,
    migrationsEnabledAtVersion: 1,
    // El servidor devuelve filas incrementales existentes como `updated`, aun
    // cuando sean nuevas para este dispositivo. La opción solo adapta cómo se
    // aplican pulls remotos; las altas locales siguen saliendo en `created`.
    sendCreatedAsUpdated: true,
    pullChanges: async ({ lastPulledAt, schemaVersion, migration }) => {
      const response = await postJson<SyncResponse>(configuration, {
        operation: 'pull',
        lastPulledAt,
        schemaVersion,
        migration: migration ?? null,
      });

      if (!Number.isSafeInteger(response.timestamp)) {
        throw new Error('El servidor devolvió un cursor de sincronización inválido.');
      }

      return {
        changes: mergeCreatedIntoUpdated(parseChanges(response.changes)),
        timestamp: response.timestamp,
      };
    },
    pushChanges: async ({ changes, lastPulledAt }) => {
      await postJson<Record<string, unknown>>(configuration, {
        operation: 'push',
        lastPulledAt,
        changes,
      });
    },
  }).catch(async (error: unknown) => {
    if (error instanceof DayAlreadyClosedError && attempt < MAX_DAY_CONFLICT_RETRIES) {
      await discardLocalDayClosing(error.date);
      return runSync(configuration, attempt + 1);
    }
    throw error;
  });
}

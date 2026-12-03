import { synchronize } from '@nozbe/watermelondb/sync';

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
  accessToken: string;
};

let currentSync: Promise<void> | null = null;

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

  return value as SyncChanges;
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(configuration.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${configuration.accessToken}`,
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

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `La sincronización falló (${response.status}).`);
  }

  return (await response.json()) as T;
}

/**
 * Sincroniza la base local con la Edge Function `sync` autenticada.
 * La función comparte una única ejecución en curso para no iniciar dos syncs
 * concurrentes sobre WatermelonDB.
 */
export function synchronizeWithServer(configuration: SyncConfiguration): Promise<void> {
  if (currentSync) {
    return currentSync;
  }

  currentSync = synchronize({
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
  }).finally(() => {
    currentSync = null;
  });

  return currentSync;
}

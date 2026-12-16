import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

// Directo al archivo: el index de database reexporta database.ts, que en los tests es este módulo.
// eslint-disable-next-line no-restricted-imports -- importar desde '../database' sería circular aquí
import { modelClasses } from '../database/models';
import { databaseSchema } from '../database/schema';

/**
 * Reemplazo de src/database/database.ts para los tests: misma base, mismos modelos y mismo
 * schema, pero LokiJS en memoria (sin SQLite/JSI ni IndexedDB). No prueba el adaptador nativo.
 */
export const database = new Database({
  adapter: new LokiJSAdapter({
    schema: databaseSchema,
    useWebWorker: false,
    useIncrementalIndexedDB: false,
  }),
  modelClasses,
});

export function clearLocalDatabaseForSignOut(): Promise<void> {
  return resetMemoryDatabase();
}

export function prepareLocalDatabaseForUser(): Promise<void> {
  return Promise.resolve();
}

/** Deja la base vacía entre tests. */
export function resetMemoryDatabase(): Promise<void> {
  return database.write(() => database.unsafeResetDatabase());
}

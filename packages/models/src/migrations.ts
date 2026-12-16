/**
 * Migraciones de WatermelonDB.
 *
 * Cada vez que se modifica el schema, se agrega una migración aquí
 * para que los dispositivos que ya tienen datos puedan actualizar su DB local.
 *
 * La versión 1 es el schema inicial — no necesita migración.
 * Las migraciones se agregan a partir de la versión 2+.
 */

export type Migration = {
  toVersion: number;
  steps: MigrationStep[];
};

export type MigrationStep =
  /**
   * Crea la tabla con las columnas del schema actual. `omitColumns`: las que agrega una migración
   * posterior; sin omitirlas, un dispositivo que salta varias versiones las crearía dos veces.
   */
  | { type: 'create_table'; name: string; omitColumns?: string[] }
  | { type: 'add_columns'; table: string; columns: { name: string; type: string; isOptional?: boolean }[] }
  | { type: 'destroy_table'; name: string };

/**
 * Lista de migraciones ordenadas por versión.
 * Se usará con `schemaMigrations()` de @nozbe/watermelondb/Schema/migrations.
 */
export const migrations: Migration[] = [
  // La versión 1 es el schema base, no requiere migración.
  {
    // v2 (2026-09): modelo de dominio del rediseño (SQL: migración 00010).
    // Tabla puente de servicios múltiples + campos nuevos. worker_id/service_id
    // pasan a opcionales, pero WatermelonDB no distingue optional en columnas ya
    // existentes (es solo validación de escritura), así que no requieren step.
    toVersion: 2,
    steps: [
      { type: 'create_table', name: 'appointment_services' },
      {
        type: 'add_columns',
        table: 'services',
        columns: [{ name: 'reapplication_days', type: 'number', isOptional: true }],
      },
      {
        type: 'add_columns',
        table: 'workers',
        columns: [{ name: 'phone', type: 'string', isOptional: true }],
      },
      {
        type: 'add_columns',
        table: 'clients',
        columns: [{ name: 'last_visit', type: 'string', isOptional: true }],
      },
    ],
  },
  {
    // v3 (2026-11): flag opcional de comisiones del negocio (SQL: migración 00013).
    toVersion: 3,
    steps: [
      {
        type: 'add_columns',
        table: 'business_config',
        columns: [{ name: 'commissions_enabled', type: 'boolean' }],
      },
    ],
  },
  {
    // v4 (2026-11): excepciones de comisión por servicio (SQL: migración 00016).
    toVersion: 4,
    steps: [{ type: 'create_table', name: 'worker_service_commissions' }],
  },
  {
    // v5 (2026-12): tasas de cambio para conversión solo visual (SQL: migración 00028, F9).
    toVersion: 5,
    steps: [
      {
        type: 'add_columns',
        table: 'business_config',
        columns: [{ name: 'exchange_rates', type: 'string', isOptional: true }],
      },
    ],
  },
  {
    // v6 (2026-12): servicios que hace cada trabajador (SQL: migración 00029).
    toVersion: 6,
    steps: [
      {
        type: 'add_columns',
        table: 'workers',
        columns: [{ name: 'service_ids', type: 'string', isOptional: true }],
      },
    ],
  },
  {
    // v7 (2026-12): cierre del día (SQL: migración 00030).
    toVersion: 7,
    steps: [
      {
        type: 'add_columns',
        table: 'workers',
        columns: [
          { name: 'daily_salary', type: 'number', isOptional: true },
          { name: 'salary_currency', type: 'string', isOptional: true },
        ],
      },
      { type: 'create_table', name: 'day_closings' },
      // closing_date llega en v8.
      { type: 'create_table', name: 'day_closing_lines', omitColumns: ['closing_date'] },
    ],
  },
  {
    // v8 (2026-12): fecha del cierre en cada línea, para "Mis días" del trabajador (SQL: 00031).
    toVersion: 8,
    steps: [
      {
        type: 'add_columns',
        table: 'day_closing_lines',
        columns: [{ name: 'closing_date', type: 'string', isOptional: true }],
      },
    ],
  },
];

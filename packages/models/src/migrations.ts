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
  | {
      type: 'create_table';
      name: string;
      omitColumns?: string[];
      /**
       * Columnas que la tabla tenía en esa versión y una posterior sacó del schema (v9). Sin
       * ellas, un dispositivo que salta varias versiones no tendría lo que el relleno lee.
       */
      legacyColumns?: { name: string; type: string }[];
    }
  | { type: 'add_columns'; table: string; columns: { name: string; type: string; isOptional?: boolean }[] }
  | { type: 'destroy_table'; name: string }
  /** SQL crudo: solo SQLite lo ejecuta (Loki, en web, lo ignora). Debe terminar en `;`. */
  | { type: 'sql'; sql: string };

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
      // worker_id llega en v10.
      { type: 'create_table', name: 'appointment_services', omitColumns: ['worker_id'] },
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
      // closing_date llega en v8; commission_paid y salary_paid, en v9 (que borra las de monto + moneda).
      {
        type: 'create_table',
        name: 'day_closing_lines',
        omitColumns: ['closing_date', 'commission_paid', 'salary_paid'],
        legacyColumns: [
          { name: 'commission_final', type: 'number' },
          { name: 'commission_currency', type: 'string' },
          { name: 'salary', type: 'number' },
          { name: 'salary_currency', type: 'string' },
        ],
      },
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
  {
    // v9 (2026-12): comisión y salario pagados en varias monedas (SQL: 00032). Las líneas que ya
    // estaban se convierten aquí: el servidor no las vuelve a mandar si el cursor ya las pasó.
    toVersion: 9,
    steps: [
      {
        type: 'add_columns',
        table: 'day_closing_lines',
        columns: [
          { name: 'commission_paid', type: 'string' },
          { name: 'salary_paid', type: 'string' },
        ],
      },
      {
        type: 'sql',
        sql:
          'UPDATE "day_closing_lines" SET ' +
          `"commission_paid" = CASE WHEN "commission_final" IS NULL OR "commission_final" <= 0 OR TRIM(COALESCE("commission_currency", '')) = '' THEN '{}' ELSE '{"' || UPPER(TRIM("commission_currency")) || '":' || CAST("commission_final" AS INTEGER) || '}' END, ` +
          `"salary_paid" = CASE WHEN "salary" IS NULL OR "salary" <= 0 OR TRIM(COALESCE("salary_currency", '')) = '' THEN '{}' ELSE '{"' || UPPER(TRIM("salary_currency")) || '":' || CAST("salary" AS INTEGER) || '}' END;`,
      },
    ],
  },
  {
    // v10 (2026-12): trabajador por servicio, cobros por servicio y turnos compartidos (SQL:
    // 00035). Sin relleno: vacío ya significa "el trabajador del turno" y "cobro del turno entero".
    toVersion: 10,
    steps: [
      {
        type: 'add_columns',
        table: 'appointments',
        columns: [{ name: 'is_shared', type: 'boolean', isOptional: true }],
      },
      {
        type: 'add_columns',
        table: 'appointment_services',
        columns: [{ name: 'worker_id', type: 'string', isOptional: true }],
      },
      {
        type: 'add_columns',
        table: 'payments',
        columns: [
          { name: 'appointment_service_id', type: 'string', isOptional: true },
          { name: 'payment_group_id', type: 'string', isOptional: true },
        ],
      },
    ],
  },
];

/**
 * WatermelonDB schema definitions.
 * Estos schemas definen las tablas locales que se sincronizan con Postgres.
 *
 * Nota: WatermelonDB maneja su propio `id` internamente.
 * Los campos `_status` y `_changed` son internos de WatermelonDB para sync.
 */

export const TABLES = {
  BUSINESS_CONFIG: 'business_config',
  USER_PROFILES: 'user_profiles',
  SERVICES: 'services',
  WORKERS: 'workers',
  CLIENTS: 'clients',
  APPOINTMENTS: 'appointments',
  APPOINTMENT_SERVICES: 'appointment_services',
  PAYMENTS: 'payments',
  WORKER_SERVICE_COMMISSIONS: 'worker_service_commissions',
  DAY_CLOSINGS: 'day_closings',
  DAY_CLOSING_LINES: 'day_closing_lines',
} as const;

export type TableName = (typeof TABLES)[keyof typeof TABLES];

/**
 * Schema version — incrementar con cada migración.
 * v2 (2026-09): modelo de dominio del rediseño (migración 00010) — tabla puente
 * appointment_services, worker_id opcional, campos nuevos.
 * v3 (2026-11): flag opcional de comisiones del negocio (migración 00013).
 * v4 (2026-11): excepciones de comisión por servicio (migración 00016) —
 * tabla worker_service_commissions.
 * v5 (2026-12): business_config.exchange_rates (migración 00028).
 * v6 (2026-12): workers.service_ids, servicios que hace cada trabajador (migración 00029).
 * v7 (2026-12): cierre del día (migración 00030) — tablas day_closings y day_closing_lines,
 * salario de referencia en workers.
 * v8 (2026-12): day_closing_lines.closing_date, copia de la fecha del cierre (migración 00031).
 * v9 (2026-12): comisión y salario pagados en varias monedas (migración 00032).
 * v10 (2026-12): trabajador por servicio y cobros por servicio (migración 00035).
 */
export const SCHEMA_VERSION = 10;

/**
 * Definición del schema para WatermelonDB.
 * Se usará con `appSchema()` de @nozbe/watermelondb.
 *
 * Estructura declarativa que después se traduce a la API de WatermelonDB
 * cuando se instale la librería en apps/mobile.
 */
export const schemaDefinition = {
  version: SCHEMA_VERSION,
  tables: {
    [TABLES.BUSINESS_CONFIG]: {
      columns: [
        { name: 'name', type: 'string' as const },
        { name: 'base_currency', type: 'string' as const },
        { name: 'timezone', type: 'string' as const },
        { name: 'commissions_enabled', type: 'boolean' as const },
        // v5 (00028): tasas de cambio del dueño, JSON en texto. El trabajador no las recibe.
        { name: 'exchange_rates', type: 'string' as const, isOptional: true },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
      ],
    },
    [TABLES.USER_PROFILES]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'role', type: 'string' as const },
        { name: 'worker_id', type: 'string' as const, isOptional: true },
        { name: 'email', type: 'string' as const },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
      ],
    },
    [TABLES.SERVICES]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'name', type: 'string' as const },
        { name: 'duration_minutes', type: 'number' as const },
        { name: 'default_price_amount', type: 'number' as const },
        { name: 'default_price_currency', type: 'string' as const },
        { name: 'is_active', type: 'boolean' as const },
        { name: 'reapplication_days', type: 'number' as const, isOptional: true },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    [TABLES.WORKERS]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'name', type: 'string' as const },
        { name: 'commission_type', type: 'string' as const },
        { name: 'commission_value', type: 'number' as const },
        { name: 'commission_currency', type: 'string' as const, isOptional: true },
        { name: 'phone', type: 'string' as const, isOptional: true },
        // v6 (00029): ids de los servicios que hace, JSON en texto. Vacío = todos.
        { name: 'service_ids', type: 'string' as const, isOptional: true },
        // v7 (00030): salario de referencia por día, entero en unidad mínima. Vacío = sin salario.
        { name: 'daily_salary', type: 'number' as const, isOptional: true },
        { name: 'salary_currency', type: 'string' as const, isOptional: true },
        { name: 'is_active', type: 'boolean' as const },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    [TABLES.CLIENTS]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'name', type: 'string' as const },
        { name: 'phone', type: 'string' as const, isOptional: true },
        { name: 'notes', type: 'string' as const, isOptional: true },
        { name: 'last_visit', type: 'string' as const, isOptional: true },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    [TABLES.APPOINTMENTS]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'date', type: 'string' as const },
        { name: 'start_time', type: 'string' as const },
        { name: 'end_time', type: 'string' as const },
        { name: 'status', type: 'string' as const },
        // service_id opcional: la fuente de verdad de servicios pasa a la tabla
        // puente appointment_services (varios servicios por turno).
        { name: 'service_id', type: 'string' as const, isOptional: true },
        // Trabajador principal: obligatorio en la app; opcional aquí por los turnos anteriores a
        // 2026-12-23. En el teléfono de un trabajador es siempre él mismo (00035).
        { name: 'worker_id', type: 'string' as const, isOptional: true },
        { name: 'client_id', type: 'string' as const },
        { name: 'notes', type: 'string' as const, isOptional: true },
        // v10 (00035): participan varios trabajadores. Lo calcula el servidor y solo lo recibe el
        // trabajador; no es una columna de Postgres.
        { name: 'is_shared', type: 'boolean' as const, isOptional: true },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    [TABLES.APPOINTMENT_SERVICES]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'appointment_id', type: 'string' as const },
        { name: 'service_id', type: 'string' as const },
        // v10 (00035): quién hace el servicio. Vacío = el trabajador principal del turno.
        { name: 'worker_id', type: 'string' as const, isOptional: true },
        { name: 'duration_minutes', type: 'number' as const, isOptional: true },
        { name: 'price_amount', type: 'number' as const, isOptional: true },
        { name: 'price_currency', type: 'string' as const, isOptional: true },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    [TABLES.PAYMENTS]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'appointment_id', type: 'string' as const },
        // v10 (00035): servicio que paga (vacío = el turno entero) y grupo de cobros registrados juntos.
        { name: 'appointment_service_id', type: 'string' as const, isOptional: true },
        { name: 'payment_group_id', type: 'string' as const, isOptional: true },
        { name: 'amount', type: 'number' as const },
        { name: 'currency', type: 'string' as const },
        { name: 'method', type: 'string' as const },
        { name: 'exchange_rate', type: 'number' as const, isOptional: true },
        { name: 'exchange_base_currency', type: 'string' as const, isOptional: true },
        { name: 'paid_at', type: 'number' as const },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    // Excepciones de comisión por servicio: sobrescriben la comisión por defecto
    // del trabajador solo para ese servicio.
    [TABLES.WORKER_SERVICE_COMMISSIONS]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'worker_id', type: 'string' as const },
        { name: 'service_id', type: 'string' as const },
        { name: 'commission_type', type: 'string' as const },
        { name: 'commission_value', type: 'number' as const },
        // Solo para fixed_per_service; el porcentaje no lleva moneda.
        { name: 'commission_currency', type: 'string' as const, isOptional: true },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    // v7 (00030): cierre del día. Solo lo recibe el dueño. Los JSON van como texto.
    [TABLES.DAY_CLOSINGS]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'closing_date', type: 'string' as const },
        { name: 'base_currency', type: 'string' as const },
        { name: 'exchange_rates', type: 'string' as const },
        { name: 'collected', type: 'string' as const },
        { name: 'collected_by_method', type: 'string' as const },
        { name: 'closed_by', type: 'string' as const },
        { name: 'closed_at', type: 'number' as const },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
    // v7 (00030): una línea por trabajador. El trabajador recibe solo las suyas y sin
    // `collected` (por eso es opcional).
    [TABLES.DAY_CLOSING_LINES]: {
      columns: [
        { name: 'business_id', type: 'string' as const },
        { name: 'closing_id', type: 'string' as const },
        // v8 (00031): fecha del cierre, que el servidor copia. El trabajador no recibe el cierre.
        { name: 'closing_date', type: 'string' as const, isOptional: true },
        { name: 'worker_id', type: 'string' as const },
        { name: 'worked', type: 'boolean' as const },
        { name: 'appointments_done', type: 'number' as const },
        { name: 'collected', type: 'string' as const, isOptional: true },
        { name: 'commission_calculated', type: 'string' as const },
        // v9 (00032): comisión y salario pagados por moneda, CurrencyAmounts en JSON. Reemplazan a
        // commission_final/commission_currency y salary/salary_currency, que quedan en la tabla
        // SQLite de los teléfonos que venían de v7-v8 pero ya no se leen ni se sincronizan.
        { name: 'commission_paid', type: 'string' as const },
        { name: 'salary_paid', type: 'string' as const },
        { name: 'note', type: 'string' as const, isOptional: true },
        { name: 'updated_at', type: 'number' as const },
        { name: 'sync_version', type: 'number' as const },
        { name: 'is_deleted', type: 'boolean' as const },
      ],
    },
  },
} as const;

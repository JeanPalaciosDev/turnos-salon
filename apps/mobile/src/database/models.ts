import { Model } from '@nozbe/watermelondb';
import { TABLES } from '@turnos/models';

/**
 * Estados de cita del modelo del rediseño (migración 00010): 6 valores.
 * created (Creado), pending (Pendiente), in_progress (En curso),
 * done (Finalizado), no_show (Ausente), cancelled (Cancelado).
 */
export type AppointmentStatusRaw =
  | 'created'
  | 'pending'
  | 'in_progress'
  | 'done'
  | 'no_show'
  | 'cancelled';

type CommissionTypeRaw = 'percentage' | 'fixed_per_service';

/**
 * Las clases registran cada colección en WatermelonDB. Los campos exponen getters/setters sobre
 * los datos raw para conservar la trazabilidad de cambios de Watermelon sin introducir una
 * configuración de decoradores.
 */
export class BusinessConfigModel extends Model {
  static table = TABLES.BUSINESS_CONFIG;
}

export class UserProfileModel extends Model {
  static table = TABLES.USER_PROFILES;
}

/**
 * Base de las tablas sincronizadas: columnas comunes (business_id, updated_at, sync_version,
 * is_deleted) y lectura/escritura tipada del raw. Una columna opcional se guarda como null.
 */
abstract class SyncedModel extends Model {
  protected read<T extends string | number | boolean>(column: string): T {
    return this._getRaw(column) as T;
  }

  protected readOptional<T extends string | number>(column: string): T | undefined {
    return (this._getRaw(column) as T | null) ?? undefined;
  }

  protected writeOptional(column: string, value: string | number | undefined): void {
    this._setRaw(column, value ?? null);
  }

  get businessId(): string {
    return this.read('business_id');
  }

  set businessId(value: string) {
    this._setRaw('business_id', value);
  }

  get updatedAt(): number {
    return this.read('updated_at');
  }

  set updatedAt(value: number) {
    this._setRaw('updated_at', value);
  }

  get syncVersion(): number {
    return this.read('sync_version');
  }

  set syncVersion(value: number) {
    this._setRaw('sync_version', value);
  }

  get isDeleted(): boolean {
    return this.read('is_deleted');
  }

  set isDeleted(value: boolean) {
    this._setRaw('is_deleted', value);
  }
}

/** Regla de comisión (tipo, valor y moneda): la del trabajador y la de sus excepciones. */
abstract class CommissionRuleModel extends SyncedModel {
  get commissionType(): CommissionTypeRaw {
    return this.read('commission_type');
  }

  set commissionType(value: CommissionTypeRaw) {
    this._setRaw('commission_type', value);
  }

  get commissionValue(): number {
    return this.read('commission_value');
  }

  set commissionValue(value: number) {
    this._setRaw('commission_value', value);
  }

  get commissionCurrency(): string | undefined {
    return this.readOptional('commission_currency');
  }

  set commissionCurrency(value: string | undefined) {
    this.writeOptional('commission_currency', value);
  }
}

export class ServiceModel extends SyncedModel {
  static table = TABLES.SERVICES;

  get name(): string {
    return this.read('name');
  }

  set name(value: string) {
    this._setRaw('name', value);
  }

  get durationMinutes(): number {
    return this.read('duration_minutes');
  }

  set durationMinutes(value: number) {
    this._setRaw('duration_minutes', value);
  }

  get defaultPriceAmount(): number {
    return this.read('default_price_amount');
  }

  set defaultPriceAmount(value: number) {
    this._setRaw('default_price_amount', value);
  }

  get defaultPriceCurrency(): string {
    return this.read('default_price_currency');
  }

  set defaultPriceCurrency(value: string) {
    this._setRaw('default_price_currency', value);
  }

  get isActive(): boolean {
    return this.read('is_active');
  }

  set isActive(value: boolean) {
    this._setRaw('is_active', value);
  }

  /** Plazo de reaplicación en días (diseño). Opcional. */
  get reapplicationDays(): number | undefined {
    return this.readOptional('reapplication_days');
  }

  set reapplicationDays(value: number | undefined) {
    this.writeOptional('reapplication_days', value);
  }
}

export class WorkerModel extends CommissionRuleModel {
  static table = TABLES.WORKERS;

  get name(): string {
    return this.read('name');
  }

  set name(value: string) {
    this._setRaw('name', value);
  }

  /** Teléfono del trabajador (diseño). Opcional. */
  get phone(): string | undefined {
    return this.readOptional('phone');
  }

  set phone(value: string | undefined) {
    this.writeOptional('phone', value);
  }

  /**
   * Servicios que hace (v6). Vacío = no se definió: hace todos. Se guarda como JSON en texto;
   * un valor ilegible cuenta como vacío.
   */
  get serviceIds(): string[] {
    const raw = this.readOptional<string>('service_ids');
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }

  set serviceIds(value: string[]) {
    this.writeOptional('service_ids', value.length > 0 ? JSON.stringify(value) : undefined);
  }

  get isActive(): boolean {
    return this.read('is_active');
  }

  set isActive(value: boolean) {
    this._setRaw('is_active', value);
  }
}

export class ClientModel extends SyncedModel {
  static table = TABLES.CLIENTS;

  get name(): string {
    return this.read('name');
  }

  set name(value: string) {
    this._setRaw('name', value);
  }

  get phone(): string | undefined {
    return this.readOptional('phone');
  }

  set phone(value: string | undefined) {
    this.writeOptional('phone', value);
  }

  get notes(): string | undefined {
    return this.readOptional('notes');
  }

  set notes(value: string | undefined) {
    this.writeOptional('notes', value);
  }

  /** Última visita del cliente (diseño), ISO "YYYY-MM-DD". Opcional. */
  get lastVisit(): string | undefined {
    return this.readOptional('last_visit');
  }

  set lastVisit(value: string | undefined) {
    this.writeOptional('last_visit', value);
  }
}

export class AppointmentModel extends SyncedModel {
  static table = TABLES.APPOINTMENTS;

  /** Fecha del turno en ISO 8601 "YYYY-MM-DD". */
  get date(): string {
    return this.read('date');
  }

  set date(value: string) {
    this._setRaw('date', value);
  }

  /** Hora de inicio "HH:mm". */
  get startTime(): string {
    return this.read('start_time');
  }

  set startTime(value: string) {
    this._setRaw('start_time', value);
  }

  /** Hora de fin "HH:mm". */
  get endTime(): string {
    return this.read('end_time');
  }

  set endTime(value: string) {
    this._setRaw('end_time', value);
  }

  get status(): AppointmentStatusRaw {
    return this.read('status');
  }

  set status(value: AppointmentStatusRaw) {
    this._setRaw('status', value);
  }

  /**
   * service_id legacy: opcional. La fuente de verdad de servicios pasó a la
   * tabla puente appointment_services (varios servicios por turno).
   */
  get serviceId(): string | undefined {
    return this.readOptional('service_id');
  }

  set serviceId(value: string | undefined) {
    this.writeOptional('service_id', value);
  }

  /** worker_id opcional: turnos "Sin asignar". */
  get workerId(): string | undefined {
    return this.readOptional('worker_id');
  }

  set workerId(value: string | undefined) {
    this.writeOptional('worker_id', value);
  }

  get clientId(): string {
    return this.read('client_id');
  }

  set clientId(value: string) {
    this._setRaw('client_id', value);
  }

  get notes(): string | undefined {
    return this.readOptional('notes');
  }

  set notes(value: string | undefined) {
    this.writeOptional('notes', value);
  }
}

export class PaymentModel extends SyncedModel {
  static table = TABLES.PAYMENTS;

  get appointmentId(): string {
    return this.read('appointment_id');
  }

  set appointmentId(value: string) {
    this._setRaw('appointment_id', value);
  }

  /** Monto entero en la unidad mínima (4500 = $45,00). */
  get amount(): number {
    return this.read('amount');
  }

  set amount(value: number) {
    this._setRaw('amount', value);
  }

  get currency(): string {
    return this.read('currency');
  }

  set currency(value: string) {
    this._setRaw('currency', value);
  }

  /** Medio de pago: cash | card | transfer | other. */
  get method(): string {
    return this.read('method');
  }

  set method(value: string) {
    this._setRaw('method', value);
  }

  /** Tipo de cambio congelado cuando la moneda del pago difiere de la base. */
  get exchangeRate(): number | undefined {
    return this.readOptional('exchange_rate');
  }

  set exchangeRate(value: number | undefined) {
    this.writeOptional('exchange_rate', value);
  }

  get exchangeBaseCurrency(): string | undefined {
    return this.readOptional('exchange_base_currency');
  }

  set exchangeBaseCurrency(value: string | undefined) {
    this.writeOptional('exchange_base_currency', value);
  }

  /** Momento del cobro (timestamp en ms). */
  get paidAt(): number {
    return this.read('paid_at');
  }

  set paidAt(value: number) {
    this._setRaw('paid_at', value);
  }
}

/**
 * Tabla puente de servicios múltiples por turno (migración 00010).
 * Guarda un snapshot de duración/precio al momento de agendar.
 */
export class AppointmentServiceModel extends SyncedModel {
  static table = TABLES.APPOINTMENT_SERVICES;

  get appointmentId(): string {
    return this.read('appointment_id');
  }

  set appointmentId(value: string) {
    this._setRaw('appointment_id', value);
  }

  get serviceId(): string {
    return this.read('service_id');
  }

  set serviceId(value: string) {
    this._setRaw('service_id', value);
  }

  get durationMinutes(): number | undefined {
    return this.readOptional('duration_minutes');
  }

  set durationMinutes(value: number | undefined) {
    this.writeOptional('duration_minutes', value);
  }

  get priceAmount(): number | undefined {
    return this.readOptional('price_amount');
  }

  set priceAmount(value: number | undefined) {
    this.writeOptional('price_amount', value);
  }

  get priceCurrency(): string | undefined {
    return this.readOptional('price_currency');
  }

  set priceCurrency(value: string | undefined) {
    this.writeOptional('price_currency', value);
  }
}

/**
 * Excepción de comisión de un trabajador para un servicio puntual (migración
 * 00016). Sobrescribe la comisión por defecto del trabajador solo en ese servicio.
 */
export class WorkerServiceCommissionModel extends CommissionRuleModel {
  static table = TABLES.WORKER_SERVICE_COMMISSIONS;

  get workerId(): string {
    return this.read('worker_id');
  }

  set workerId(value: string) {
    this._setRaw('worker_id', value);
  }

  get serviceId(): string {
    return this.read('service_id');
  }

  set serviceId(value: string) {
    this._setRaw('service_id', value);
  }
}

export const modelClasses = [
  BusinessConfigModel,
  UserProfileModel,
  ServiceModel,
  WorkerModel,
  ClientModel,
  AppointmentModel,
  AppointmentServiceModel,
  PaymentModel,
  WorkerServiceCommissionModel,
];

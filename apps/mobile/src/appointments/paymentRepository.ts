import { Q } from '@nozbe/watermelondb';
import {
  canRecordPayment,
  canViewPayments,
  type UserProfile,
  validatePayment,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { generateUuidV7 } from '../auth/uuid';
import { database, type PaymentModel } from '../database';
import { requireBusinessBaseCurrency } from '../services/serviceRepository';
import { ValidationError } from '../lib/errors';
import { getAppointmentServices } from './appointmentServiceRepository';

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'other';

/** Lo que un cobro paga de un servicio del turno. Monto entero en la unidad mínima. */
export type PaymentPart = {
  /** Servicio del turno. Solo falta en turnos anteriores que no tienen servicios. */
  lineId?: string;
  amount: number;
};

/**
 * Datos que la UI envía para registrar un cobro: una moneda, un método y uno o más servicios, cada
 * uno con su monto. paidAt opcional: por defecto, ahora.
 */
export type PaymentDraft = {
  appointmentId: string;
  parts: PaymentPart[];
  currency: string;
  method: PaymentMethod;
  paidAt?: number;
};

export class PaymentValidationError extends ValidationError {
  constructor(messages: string[]) {
    super(messages);
    this.name = 'PaymentValidationError';
  }
}

function getPaymentsCollection() {
  return database.get<PaymentModel>(TABLES.PAYMENTS);
}

function assertCanRecord(profile: UserProfile): void {
  if (!canRecordPayment(profile)) {
    throw new Error('Solo la cuenta owner puede registrar cobros.');
  }
}

function assertCanView(profile: UserProfile): void {
  if (!canViewPayments(profile)) {
    throw new Error('Solo la cuenta owner puede ver los cobros.');
  }
}

function assertPaymentBelongsToProfile(payment: PaymentModel, profile: UserProfile): void {
  if (payment.businessId !== profile.business_id || payment.isDeleted) {
    throw new Error('El cobro no existe o no pertenece al negocio actual.');
  }
}

/**
 * Observa los cobros activos de un turno, más recientes primero. Solo owner
 * (canViewPayments). Aislamiento por business_id en la query.
 */
export function observePaymentsForAppointment(profile: UserProfile, appointmentId: string) {
  assertCanView(profile);

  return getPaymentsCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('appointment_id', appointmentId),
      Q.where('is_deleted', false),
      Q.sortBy('paid_at', Q.desc)
    )
    .observe();
}

function fetchActivePayments(profile: UserProfile, appointmentId: string): Promise<PaymentModel[]> {
  assertCanView(profile);
  return getPaymentsCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('appointment_id', appointmentId),
      Q.where('is_deleted', false)
    )
    .fetch();
}

/** Servicios del turno que tienen al menos un cobro activo. Solo owner. */
export async function getPaidLineIds(
  profile: UserProfile,
  appointmentId: string
): Promise<Set<string>> {
  const payments = await fetchActivePayments(profile, appointmentId);
  return new Set(payments.flatMap((p) => p.appointmentServiceId ?? []));
}

/** Si el turno tiene al menos un cobro activo. Solo owner (canViewPayments). */
export async function hasActivePayments(profile: UserProfile, appointmentId: string): Promise<boolean> {
  return (await fetchActivePayments(profile, appointmentId)).length > 0;
}

/** Cada parte tiene que pagar un servicio distinto y activo de ese turno. */
async function assertPartsBelongToAppointment(
  profile: UserProfile,
  { appointmentId, parts }: PaymentDraft
): Promise<void> {
  const lines = new Set((await getAppointmentServices(profile, appointmentId)).map((l) => l.id));
  const valid =
    lines.size === 0
      ? parts.length === 1 && !parts[0]?.lineId
      : parts.length > 0 &&
        new Set(parts.map((p) => p.lineId)).size === parts.length &&
        parts.every((p) => p.lineId !== undefined && lines.has(p.lineId));
  if (!valid) throw new PaymentValidationError(['Elige qué servicio se cobra.']);
}

/**
 * Registra un cobro en un turno. Un turno (y también un mismo servicio) admite varios cobros y
 * puede no tener ninguno; no se exige que cuadren con el precio. Un cobro que paga varios servicios
 * guarda una fila por servicio: así cada monto suma a quien lo hizo (00035) y se anula por separado.
 * `payment_group_id` solo deja constancia de que se registraron juntas. El cobro se guarda en su moneda real, sin tipo de cambio (F9).
 */
export async function recordPayment(
  profile: UserProfile,
  draft: PaymentDraft
): Promise<PaymentModel[]> {
  assertCanRecord(profile);

  if (!draft.appointmentId) {
    throw new PaymentValidationError(['El cobro debe asociarse a un turno.']);
  }
  await assertPartsBelongToAppointment(profile, draft);

  // Sin moneda base conocida no se registra el cobro (F5), aunque la conversión sea visual.
  await requireBusinessBaseCurrency(profile);
  const currency = draft.currency.trim().toUpperCase();

  const errors = draft.parts.flatMap(({ amount }) =>
    validatePayment({ amount, currency, method: draft.method })
  );
  if (errors.length > 0) {
    throw new PaymentValidationError([...new Set(errors)]);
  }

  const now = Date.now();
  const groupId = draft.parts.length > 1 ? generateUuidV7() : undefined;

  return database.write(async () => {
    const payments = draft.parts.map((part) =>
      getPaymentsCollection().prepareCreate((payment) => {
        // Watermelon debe usar el mismo UUID que PostgreSQL; el alta viaja en `created`.
        payment._raw.id = generateUuidV7();
        payment.businessId = profile.business_id;
        payment.appointmentId = draft.appointmentId;
        payment.appointmentServiceId = part.lineId;
        payment.paymentGroupId = groupId;
        payment.amount = part.amount;
        payment.currency = currency;
        payment.method = draft.method;
        // F9: el cobro se guarda en su moneda real, sin tipo de cambio. Las columnas
        // exchange_rate/exchange_base_currency quedan solo con el histórico anterior.
        payment.exchangeRate = undefined;
        payment.exchangeBaseCurrency = undefined;
        payment.paidAt = draft.paidAt ?? now;
        payment.isDeleted = false;
        payment.updatedAt = now;
        // El servidor reemplaza este valor por su cursor autoritativo en el primer pull.
        payment.syncVersion = 0;
      })
    );
    await database.batch(...payments);
    return payments;
  });
}

/**
 * Anula un cobro con soft delete (is_deleted=true). Nunca borra físicamente, preservando el
 * historial de caja. Los que se registraron junto con él no cambian. Solo owner.
 */
export async function voidPayment(profile: UserProfile, paymentId: string): Promise<void> {
  assertCanRecord(profile);
  const payment = await getPaymentsCollection().find(paymentId);
  assertPaymentBelongsToProfile(payment, profile);

  await database.write(() =>
    payment.update((record) => {
      record.isDeleted = true;
      record.updatedAt = Date.now();
    })
  );
}

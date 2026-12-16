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


export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'other';

/**
 * Datos que la UI envía para registrar un cobro. El monto es entero en la unidad
 * mínima. El tipo de cambio solo se exige cuando la moneda difiere de la base del
 * negocio (lo valida validatePayment). paidAt opcional: por defecto, ahora.
 */
export type PaymentDraft = {
  appointmentId: string;
  amount: number;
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

/** Si el turno tiene al menos un cobro activo. Solo owner (canViewPayments). */
export async function hasActivePayments(profile: UserProfile, appointmentId: string): Promise<boolean> {
  assertCanView(profile);
  const count = await getPaymentsCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('appointment_id', appointmentId),
      Q.where('is_deleted', false)
    )
    .fetchCount();
  return count > 0;
}

/**
 * Registra un cobro en un turno. Un turno admite varios cobros (multi-método) y
 * puede no tener ninguno; los cobros no cuadran contra ningún total. La validación
 * es intrínseca (validatePayment): monto entero > 0, método válido y moneda ISO. El cobro se
 * guarda en su moneda real, sin tipo de cambio (F9).
 */
export async function recordPayment(
  profile: UserProfile,
  draft: PaymentDraft
): Promise<PaymentModel> {
  assertCanRecord(profile);

  if (!draft.appointmentId) {
    throw new PaymentValidationError(['El cobro debe asociarse a un turno.']);
  }

  // Sin moneda base conocida no se registra el cobro (F5), aunque la conversión sea visual.
  await requireBusinessBaseCurrency(profile);
  const currency = draft.currency.trim().toUpperCase();

  const errors = validatePayment({ amount: draft.amount, currency, method: draft.method });

  if (errors.length > 0) {
    throw new PaymentValidationError([...new Set(errors)]);
  }

  const id = generateUuidV7();
  const paidAt = draft.paidAt ?? Date.now();

  return database.write(async () =>
    getPaymentsCollection().create((payment) => {
      // Watermelon debe usar el mismo UUID que PostgreSQL; el alta viaja en `created`.
      payment._raw.id = id;
      payment.businessId = profile.business_id;
      payment.appointmentId = draft.appointmentId;
      payment.amount = draft.amount;
      payment.currency = currency;
      payment.method = draft.method;
      // F9: el cobro se guarda en su moneda real, sin tipo de cambio. Las columnas
      // exchange_rate/exchange_base_currency quedan solo con el histórico anterior.
      payment.exchangeRate = undefined;
      payment.exchangeBaseCurrency = undefined;
      payment.paidAt = paidAt;
      payment.isDeleted = false;
      payment.updatedAt = Date.now();
      // El servidor reemplaza este valor por su cursor autoritativo en el primer pull.
      payment.syncVersion = 0;
    })
  );
}

/**
 * Anula un cobro con soft delete (is_deleted=true). Nunca borra físicamente,
 * preservando el historial de caja. Solo owner.
 */
export async function voidPayment(
  profile: UserProfile,
  paymentId: string
): Promise<PaymentModel> {
  assertCanRecord(profile);
  const payment = await getPaymentsCollection().find(paymentId);
  assertPaymentBelongsToProfile(payment, profile);

  return database.write(async () =>
    payment.update((record) => {
      assertPaymentBelongsToProfile(record, profile);
      record.isDeleted = true;
      record.updatedAt = Date.now();
    })
  );
}

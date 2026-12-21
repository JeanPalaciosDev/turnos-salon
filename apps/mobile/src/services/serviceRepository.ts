import { Q } from '@nozbe/watermelondb';
import {
  canManageServices,
  FLEXIBLE_DURATION_MINUTES,
  isFlexibleDuration,
  type UserProfile,
  validateService,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { generateUuidV7 } from '../auth/uuid';
import { database, type ServiceModel } from '../database';
import { ValidationError } from '../lib/errors';

export type ServiceDraft = {
  name: string;
  /** 0 = sin duración fija (solo si `flexibleDuration`). */
  durationMinutes: number;
  /** El servicio no tiene duración fija: se guarda 0. Sin esto, la duración debe ser > 0. */
  flexibleDuration?: boolean;
  /** 0 = precio a definir (se fija al cobrar). */
  defaultPriceAmount: number;
  defaultPriceCurrency: string;
  /** Plazo de reaplicación en días (diseño). Opcional. */
  reapplicationDays?: number;
};

export class ServiceValidationError extends ValidationError {
  constructor(messages: string[]) {
    super(messages);
    this.name = 'ServiceValidationError';
  }
}

function getServicesCollection() {
  return database.get<ServiceModel>(TABLES.SERVICES);
}

function assertCanManageServices(profile: UserProfile): void {
  if (!canManageServices(profile)) {
    throw new Error('Solo la cuenta owner puede administrar servicios.');
  }
}

function normalizeDraft(draft: ServiceDraft): ServiceDraft {
  const normalized: ServiceDraft = {
    name: draft.name.trim(),
    durationMinutes: draft.flexibleDuration ? FLEXIBLE_DURATION_MINUTES : draft.durationMinutes,
    defaultPriceAmount: draft.defaultPriceAmount,
    defaultPriceCurrency: draft.defaultPriceCurrency.trim().toUpperCase(),
    reapplicationDays:
      draft.reapplicationDays !== undefined &&
      Number.isSafeInteger(draft.reapplicationDays) &&
      draft.reapplicationDays >= 0
        ? draft.reapplicationDays
        : undefined,
  };
  const errors = validateService({
    name: normalized.name,
    duration_minutes: normalized.durationMinutes,
    default_price_amount: normalized.defaultPriceAmount,
  });

  // Duración 0 solo si el servicio se marcó "sin duración fija" (00033).
  if (
    !Number.isSafeInteger(normalized.durationMinutes) ||
    normalized.durationMinutes < 0 ||
    (!draft.flexibleDuration && isFlexibleDuration(normalized.durationMinutes))
  ) {
    errors.push('Indica la duración o activa "Sin duración fija".');
  }

  // Precio 0 = a definir (00033).
  if (!Number.isSafeInteger(normalized.defaultPriceAmount) || normalized.defaultPriceAmount < 0) {
    errors.push('El precio debe ser un monto válido, o déjalo vacío si se define al cobrar.');
  }

  if (!/^[A-Z]{3}$/.test(normalized.defaultPriceCurrency)) {
    errors.push('La moneda debe usar un código ISO de tres letras, por ejemplo ARS.');
  }

  if (errors.length > 0) {
    throw new ServiceValidationError([...new Set(errors)]);
  }

  return normalized;
}

function assertServiceBelongsToProfile(service: ServiceModel, profile: UserProfile): void {
  if (service.businessId !== profile.business_id || service.isDeleted) {
    throw new Error('El servicio no existe o no pertenece al negocio actual.');
  }
}

function assignEditableFields(service: ServiceModel, draft: ServiceDraft): void {
  service.name = draft.name;
  service.durationMinutes = draft.durationMinutes;
  service.defaultPriceAmount = draft.defaultPriceAmount;
  service.defaultPriceCurrency = draft.defaultPriceCurrency;
  service.reapplicationDays = draft.reapplicationDays;
  service.updatedAt = Date.now();
}

/**
 * Lectura del catálogo para cualquier rol (el trabajador lo necesita para mostrar
 * el nombre y la duración de sus turnos). Solo lectura: no expone escrituras.
 */
export function observeServiceCatalog(profile: UserProfile) {
  return getServicesCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('is_deleted', false),
      Q.sortBy('name', Q.asc)
    )
    .observe();
}

export function observeServices(profile: UserProfile) {
  assertCanManageServices(profile);

  return getServicesCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('is_deleted', false),
      Q.sortBy('name', Q.asc)
    )
    .observe();
}

export async function getService(profile: UserProfile, serviceId: string): Promise<ServiceModel> {
  assertCanManageServices(profile);
  const service = await getServicesCollection().find(serviceId);
  assertServiceBelongsToProfile(service, profile);
  return service;
}

/** Mensaje único para cuando la configuración del negocio aún no llegó al teléfono (F5). */
export const BASE_CURRENCY_UNAVAILABLE_MESSAGE =
  'Todavía no se descargó la moneda base del negocio. Conéctate a internet y espera unos segundos.';

export class BaseCurrencyUnavailableError extends Error {
  constructor() {
    super(BASE_CURRENCY_UNAVAILABLE_MESSAGE);
    this.name = 'BaseCurrencyUnavailableError';
  }
}

/**
 * Moneda base del negocio leída de la base local, o null si el primer pull todavía no trajo
 * business_config. Nunca se inventa un valor: un default (antes 'ARS') guardaba cobros y
 * precios en una moneda equivocada sin avisar (F5).
 */
export async function getBusinessBaseCurrency(profile: UserProfile): Promise<string | null> {
  try {
    const business = await database.get(TABLES.BUSINESS_CONFIG).find(profile.business_id);
    const currency = business._getRaw('base_currency');

    if (typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)) {
      return currency;
    }
  } catch {
    // El primer pull puede no haber terminado todavía.
  }

  return null;
}

/** Como getBusinessBaseCurrency, pero lanza si aún no se conoce: para operaciones con dinero. */
export async function requireBusinessBaseCurrency(profile: UserProfile): Promise<string> {
  const currency = await getBusinessBaseCurrency(profile);
  if (!currency) throw new BaseCurrencyUnavailableError();
  return currency;
}

export async function createService(
  profile: UserProfile,
  draft: ServiceDraft
): Promise<ServiceModel> {
  assertCanManageServices(profile);
  const normalized = normalizeDraft(draft);
  const id = generateUuidV7();

  return database.write(async () =>
    getServicesCollection().create((service) => {
      // Watermelon debe usar el mismo UUID que PostgreSQL; no hay remote_id alternativo.
      service._raw.id = id;
      service.businessId = profile.business_id;
      service.name = normalized.name;
      service.durationMinutes = normalized.durationMinutes;
      service.defaultPriceAmount = normalized.defaultPriceAmount;
      service.defaultPriceCurrency = normalized.defaultPriceCurrency;
      service.isActive = true;
      service.reapplicationDays = normalized.reapplicationDays;
      service.isDeleted = false;
      service.updatedAt = Date.now();
      // El servidor reemplaza este valor por su cursor autoritativo en el primer pull.
      service.syncVersion = 0;
    })
  );
}

export async function updateService(
  profile: UserProfile,
  serviceId: string,
  draft: ServiceDraft
): Promise<ServiceModel> {
  assertCanManageServices(profile);
  const normalized = normalizeDraft(draft);
  const service = await getService(profile, serviceId);

  return database.write(async () =>
    service.update((record) => {
      assertServiceBelongsToProfile(record, profile);
      assignEditableFields(record, normalized);
    })
  );
}

export async function setServiceActive(
  profile: UserProfile,
  serviceId: string,
  isActive: boolean
): Promise<ServiceModel> {
  assertCanManageServices(profile);
  const service = await getService(profile, serviceId);

  return database.write(async () =>
    service.update((record) => {
      assertServiceBelongsToProfile(record, profile);
      record.isActive = isActive;
      record.updatedAt = Date.now();
    })
  );
}

/**
 * Eliminación con soft delete (is_deleted): el servicio sale de las listas y no se
 * borra físicamente. Para pausarlo sin quitarlo, usar setServiceActive(false).
 */
export async function deleteService(profile: UserProfile, serviceId: string): Promise<ServiceModel> {
  assertCanManageServices(profile);
  const service = await getService(profile, serviceId);

  return database.write(async () =>
    service.update((record) => {
      assertServiceBelongsToProfile(record, profile);
      record.isDeleted = true;
      record.updatedAt = Date.now();
    })
  );
}

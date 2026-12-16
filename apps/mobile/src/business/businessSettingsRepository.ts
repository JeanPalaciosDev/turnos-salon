import { useEffect, useState } from 'react';
import {
  acceptedCurrencies,
  canManageBusinessSettings,
  parseExchangeRates,
  validateBusinessSettings,
  validateExchangeRates,
  type ExchangeRates,
  type UserProfile,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { database, type BusinessConfigModel } from '../database';
import { findTimezone } from '../lib/timezones';
import { getSupabaseClient } from '../lib/supabase';
import { ValidationError } from '../lib/errors';

/** Ajustes editables del negocio (business_config). */
export type BusinessSettings = {
  name: string;
  baseCurrency: string;
  timezone: string;
  /** Tasas de cambio del dueño (F9). Null si no hay; el trabajador nunca las recibe. */
  exchangeRates?: ExchangeRates | null;
};

export class BusinessSettingsValidationError extends ValidationError {
  constructor(messages: string[]) {
    super(messages, '. ');
    this.name = 'BusinessSettingsValidationError';
  }
}

function readSettings(record: BusinessConfigModel): BusinessSettings {
  const name = record._getRaw('name');
  const currency = record._getRaw('base_currency');
  const timezone = record._getRaw('timezone');
  const exchangeRates = record._getRaw('exchange_rates');
  return {
    exchangeRates: parseExchangeRates(typeof exchangeRates === 'string' ? exchangeRates : null),
    name: typeof name === 'string' ? name : '',
    // base_currency es NOT NULL en el servidor; '' solo si la fila local llegara incompleta.
    baseCurrency: typeof currency === 'string' ? currency : '',
    timezone: typeof timezone === 'string' ? timezone : 'America/Argentina/Buenos_Aires',
  };
}

/**
 * Actualiza nombre, moneda base y zona horaria del negocio. business_config no es
 * mutable por el push genérico, así que el cambio va por la RPC update_business_settings
 * (owner-only, SECURITY DEFINER) con update local optimista; el pull confirma el valor
 * autoritativo. Requiere conexión.
 */
export async function updateBusinessSettings(
  profile: UserProfile,
  settings: BusinessSettings
): Promise<void> {
  if (!canManageBusinessSettings(profile)) {
    throw new Error('Solo la cuenta owner puede editar los ajustes del negocio.');
  }

  const name = settings.name.trim();
  const baseCurrency = settings.baseCurrency.trim().toUpperCase();
  const timezone = settings.timezone.trim();

  const errors = validateBusinessSettings({
    name,
    base_currency: baseCurrency,
    timezone,
  });
  if (!findTimezone(timezone)) {
    errors.push('Elige una zona horaria de la lista');
  }
  if (errors.length > 0) throw new BusinessSettingsValidationError(errors);

  const { error } = await getSupabaseClient().rpc('update_business_settings', {
    p_name: name,
    p_base_currency: baseCurrency,
    p_timezone: timezone,
  });

  if (error) {
    throw new Error(`No se pudo guardar los ajustes del negocio: ${error.message}`);
  }

  let record: BusinessConfigModel;
  try {
    record = await database
      .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
      .find(profile.business_id);
  } catch {
    return;
  }

  await database.write(async () =>
    record.update((row) => {
      row._setRaw('name', name);
      row._setRaw('base_currency', baseCurrency);
      row._setRaw('timezone', timezone);
      row._setRaw('updated_at', Date.now());
    })
  );
}

/**
 * Guarda las tasas de cambio del negocio (F9). Cada tasa es un entero en millonésimas de la
 * moneda base por 1 unidad de la moneda (RATE_SCALE). Reemplaza el conjunto completo. Como el
 * resto de los ajustes, va por RPC (set_exchange_rates, owner-only) con update local optimista;
 * el pull confirma el valor. Requiere conexión.
 */
export async function updateExchangeRates(
  profile: UserProfile,
  baseCurrency: string,
  rates: Record<string, number>
): Promise<void> {
  if (!canManageBusinessSettings(profile)) {
    throw new Error('Solo la cuenta owner puede editar las tasas de cambio.');
  }
  const base = baseCurrency.trim().toUpperCase();
  const errors = validateExchangeRates(rates, base);
  if (errors.length > 0) throw new BusinessSettingsValidationError(errors);

  const { error } = await getSupabaseClient().rpc('set_exchange_rates', { p_rates: rates });
  if (error) {
    const isNetwork = !error.code && /fetch|network|failed to fetch|timeout/i.test(error.message ?? '');
    throw new Error(
      isNetwork
        ? 'Necesitas conexión para guardar las tasas de cambio.'
        : `No se pudieron guardar las tasas de cambio: ${error.message}`
    );
  }

  let record: BusinessConfigModel;
  try {
    record = await database
      .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
      .find(profile.business_id);
  } catch {
    return;
  }
  await database.write(async () =>
    record.update((row) => {
      row._setRaw('exchange_rates', JSON.stringify({ base, rates }));
      row._setRaw('updated_at', Date.now());
    })
  );
}

/**
 * Observa los ajustes del negocio. Emite undefined hasta que el primer pull trae
 * business_config y se actualiza cuando la fila cambia.
 */
export function useBusinessSettings(profile: UserProfile | null): BusinessSettings | undefined {
  const [settings, setSettings] = useState<BusinessSettings | undefined>(undefined);

  useEffect(() => {
    if (!profile) {
      setSettings(undefined);
      return;
    }

    let active = true;
    const subscription = database
      .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
      .findAndObserve(profile.business_id)
      .subscribe({
        next: (record) => {
          if (active) setSettings(record ? readSettings(record) : undefined);
        },
        error: () => {
          if (active) setSettings(undefined);
        },
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [profile]);

  return settings;
}

/**
 * Moneda base (vacía mientras no se conoce, F5) y monedas aceptadas del negocio, en vivo. Para
 * los selectores de moneda del precio de un servicio y del cobro.
 */
export function useBusinessCurrencies(profile: UserProfile | null): {
  baseCurrency: string;
  accepted: string[];
} {
  const settings = useBusinessSettings(profile);
  const baseCurrency = settings?.baseCurrency ?? '';
  return { baseCurrency, accepted: acceptedCurrencies(baseCurrency, settings?.exchangeRates ?? null) };
}

/** Aclaración bajo un selector de moneda cuando el negocio acepta solo la base. */
export const ONLY_BASE_CURRENCY_HINT =
  'Para usar otra moneda, agrégala en Ajustes → Monedas aceptadas.';

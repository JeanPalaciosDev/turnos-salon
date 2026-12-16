import { useCallback, useState } from 'react';

import { MoneyField } from '../components/MoneyField';
import { DurationField, FormGroup, FormHint, FormInput, FormLabel } from '../components/forms';
import type { ServiceModel } from '../database';
import { formatMoneyInput, parseMoneyInput } from '../lib/money';
import { ONLY_BASE_CURRENCY_HINT } from '../business/businessSettingsRepository';
import { BASE_CURRENCY_UNAVAILABLE_MESSAGE, type ServiceDraft } from './serviceRepository';

/** Estado de los campos de servicio (alta y edición), como texto mientras se edita. */
export function useServiceFormState() {
  const [name, setName] = useState('');
  const [hours, setHours] = useState('0');
  const [minutes, setMinutes] = useState('0');
  const [price, setPrice] = useState('');
  const [reapplication, setReapplication] = useState('');
  // Moneda del precio elegida; vacía = la moneda base del negocio. Puede diferir de la base.
  const [currency, setCurrency] = useState('');

  /** Precarga los campos con un servicio guardado. */
  const fill = useCallback((service: ServiceModel) => {
    setName(service.name);
    setHours(String(Math.floor(service.durationMinutes / 60)));
    setMinutes(String(service.durationMinutes % 60));
    setPrice(formatMoneyInput(service.defaultPriceAmount));
    setCurrency(service.defaultPriceCurrency);
    setReapplication(
      service.reapplicationDays !== undefined ? String(service.reapplicationDays) : ''
    );
  }, []);

  /** Moneda efectiva del precio: la elegida o, si no hay, la base del negocio. */
  const currencyOr = (baseCurrency: string) => currency || baseCurrency;

  /** Convierte los campos al borrador del repositorio, con el precio en su moneda. */
  const toDraft = (baseCurrency: string): ServiceDraft => ({
    name,
    durationMinutes: (Number.parseInt(hours, 10) || 0) * 60 + (Number.parseInt(minutes, 10) || 0),
    defaultPriceAmount: parseMoneyInput(price),
    defaultPriceCurrency: currencyOr(baseCurrency),
    reapplicationDays: reapplication.trim() ? Number.parseInt(reapplication, 10) : undefined,
  });

  return {
    name,
    setName,
    hours,
    setHours,
    minutes,
    setMinutes,
    price,
    setPrice,
    reapplication,
    setReapplication,
    setCurrency,
    currencyOr,
    fill,
    toDraft,
  };
}

interface ServiceFormFieldsProps {
  form: ReturnType<typeof useServiceFormState>;
  /** Moneda base del negocio; vacía mientras no se conoce (F5). */
  baseCurrency: string;
  /** Monedas aceptadas por el negocio (la base primero). */
  accepted: string[];
}

function currencyHint(currency: string, baseCurrency: string, accepted: string[]): string {
  if (!baseCurrency) return BASE_CURRENCY_UNAVAILABLE_MESSAGE;
  if (currency !== baseCurrency) {
    return `El precio queda en ${currency}. Los totales en ${baseCurrency} se calculan con las tasas de Ajustes.`;
  }
  return accepted.length > 1
    ? `Moneda base del negocio: ${baseCurrency}`
    : `Moneda base del negocio: ${baseCurrency}. ${ONLY_BASE_CURRENCY_HINT}`;
}

/** Nombre, duración, plazo de reaplicación, precio y moneda de un servicio. */
export function ServiceFormFields({ form, baseCurrency, accepted }: ServiceFormFieldsProps) {
  const currency = form.currencyOr(baseCurrency);

  return (
    <>
      <FormGroup>
        <FormLabel label="Nombre" required />
        <FormInput value={form.name} onChangeText={form.setName} placeholder="Nombre del servicio" />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Duración" />
        <DurationField
          hours={form.hours}
          minutes={form.minutes}
          onHoursChange={form.setHours}
          onMinutesChange={form.setMinutes}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Plazo de reaplicación (días)" optional />
        <FormInput
          value={form.reapplication}
          onChangeText={form.setReapplication}
          placeholder="Ej. 30"
          keyboardType="number-pad"
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Precio" />
        <MoneyField
          value={form.price}
          onChangeText={form.setPrice}
          currency={currency}
          onCurrencyChange={form.setCurrency}
          accepted={accepted}
          title="Moneda del precio"
        />
        <FormHint
          text={currencyHint(currency, baseCurrency, accepted)}
          variant={baseCurrency ? 'default' : 'error'}
        />
      </FormGroup>
    </>
  );
}

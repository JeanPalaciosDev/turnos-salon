import { useCallback, useState } from 'react';

import {
  DurationField,
  FieldWithSuffix,
  FormGroup,
  FormHint,
  FormInput,
  FormLabel,
} from '../components/forms';
import type { ServiceModel } from '../database';
import { formatMoneyInput, parseMoneyInput } from '../lib/money';
import { BASE_CURRENCY_UNAVAILABLE_MESSAGE, type ServiceDraft } from './serviceRepository';

/** Estado de los campos de servicio (alta y edición), como texto mientras se edita. */
export function useServiceFormState() {
  const [name, setName] = useState('');
  const [hours, setHours] = useState('0');
  const [minutes, setMinutes] = useState('0');
  const [price, setPrice] = useState('');
  const [reapplication, setReapplication] = useState('');

  /** Precarga los campos con un servicio guardado. */
  const fill = useCallback((service: ServiceModel) => {
    setName(service.name);
    setHours(String(Math.floor(service.durationMinutes / 60)));
    setMinutes(String(service.durationMinutes % 60));
    setPrice(formatMoneyInput(service.defaultPriceAmount));
    setReapplication(
      service.reapplicationDays !== undefined ? String(service.reapplicationDays) : ''
    );
  }, []);

  /** Convierte los campos al borrador del repositorio, con el precio en la moneda base. */
  const toDraft = (currency: string): ServiceDraft => ({
    name,
    durationMinutes: (Number.parseInt(hours, 10) || 0) * 60 + (Number.parseInt(minutes, 10) || 0),
    defaultPriceAmount: parseMoneyInput(price),
    defaultPriceCurrency: currency,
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
    fill,
    toDraft,
  };
}

interface ServiceFormFieldsProps {
  form: ReturnType<typeof useServiceFormState>;
  /** Moneda base del negocio; vacía mientras no se conoce (F5). */
  currency: string;
}

/** Nombre, duración, plazo de reaplicación y precio de un servicio. */
export function ServiceFormFields({ form, currency }: ServiceFormFieldsProps) {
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
        <FieldWithSuffix
          value={form.price}
          onChangeText={form.setPrice}
          suffix={currency}
          placeholder="0,00"
          keyboardType="decimal-pad"
        />
      </FormGroup>

      {currency ? null : <FormHint text={BASE_CURRENCY_UNAVAILABLE_MESSAGE} variant="error" />}
    </>
  );
}

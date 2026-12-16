import { useState } from 'react';

import { FormGroup, FormHint, FormLabel, FormSelect } from './forms';
import { SelectModal } from './modals';
import { CURRENCY_OPTIONS, currencyDisplay } from './modals/currencyOptions';
import { getTimezoneOptions, timezoneDisplay } from './modals/timezoneOptions';

interface BusinessLocaleFieldsProps {
  currency: string;
  onCurrencyChange: (currency: string) => void;
  timezone: string;
  onTimezoneChange: (timezone: string) => void;
  /** Aclaración bajo la moneda base (en ajustes: qué pasa con lo ya registrado). */
  currencyHint?: string;
}

/**
 * Moneda base y zona horaria del negocio, con sus selectores. Son listas cerradas para evitar
 * entrada libre inválida. Lo usan el alta del salón y los ajustes.
 */
export function BusinessLocaleFields({
  currency,
  onCurrencyChange,
  timezone,
  onTimezoneChange,
  currencyHint,
}: BusinessLocaleFieldsProps) {
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [timezoneOpen, setTimezoneOpen] = useState(false);

  return (
    <>
      <FormGroup>
        <FormLabel label="Moneda base" />
        <FormSelect
          value={currencyDisplay(currency)}
          placeholder="Elegir moneda"
          onPress={() => setCurrencyOpen(true)}
        />
        {currencyHint ? <FormHint text={currencyHint} /> : null}
      </FormGroup>
      <FormGroup>
        <FormLabel label="Zona horaria" />
        <FormSelect
          value={timezoneDisplay(timezone)}
          placeholder="Elegir zona horaria"
          onPress={() => setTimezoneOpen(true)}
        />
      </FormGroup>

      <SelectModal
        visible={currencyOpen}
        title="Moneda base"
        options={CURRENCY_OPTIONS}
        searchable
        searchPlaceholder="Buscar moneda..."
        selected={currency}
        onSelect={onCurrencyChange}
        onClose={() => setCurrencyOpen(false)}
      />
      <SelectModal
        visible={timezoneOpen}
        title="Zona horaria"
        options={getTimezoneOptions()}
        searchable
        searchPlaceholder="Buscar país o ciudad..."
        selected={timezone}
        onSelect={onTimezoneChange}
        onClose={() => setTimezoneOpen(false)}
      />
    </>
  );
}

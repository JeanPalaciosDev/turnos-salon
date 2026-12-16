import { useState } from 'react';

import { CurrencyField } from './CurrencyField';
import { FormGroup, FormLabel, FormSelect } from './forms';
import { SelectModal } from './modals';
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
  const [timezoneOpen, setTimezoneOpen] = useState(false);

  return (
    <>
      <CurrencyField
        label="Moneda base"
        title="Moneda base"
        currency={currency}
        onChange={onCurrencyChange}
        hint={currencyHint}
      />
      <FormGroup>
        <FormLabel label="Zona horaria" />
        <FormSelect
          value={timezoneDisplay(timezone)}
          placeholder="Elegir zona horaria"
          onPress={() => setTimezoneOpen(true)}
        />
      </FormGroup>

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

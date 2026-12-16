import { useState } from 'react';

import { FormGroup, FormHint, FormLabel, FormSelect } from './forms';
import { SelectModal } from './modals';
import { CURRENCY_OPTIONS, currencyDisplay } from './modals/currencyOptions';

interface CurrencyFieldProps {
  label: string;
  /** Título del selector que se abre. */
  title: string;
  currency: string;
  onChange: (currency: string) => void;
  /** Aclaración bajo el campo. */
  hint?: string;
  /** Muestra la aclaración como error (p. ej., moneda base desconocida). */
  hintIsError?: boolean;
}

/**
 * Campo de moneda con su selector (lista cerrada de códigos ISO, con búsqueda). Lo usa la moneda
 * base del negocio; los montos eligen su moneda en el propio campo (MoneyField).
 */
export function CurrencyField({
  label,
  title,
  currency,
  onChange,
  hint,
  hintIsError = false,
}: CurrencyFieldProps) {
  const [open, setOpen] = useState(false);

  return (
    <FormGroup>
      <FormLabel label={label} />
      <FormSelect
        value={currencyDisplay(currency)}
        placeholder="Elegir moneda"
        onPress={() => setOpen(true)}
      />
      {hint ? <FormHint text={hint} variant={hintIsError ? 'error' : 'default'} /> : null}
      <SelectModal
        visible={open}
        title={title}
        options={CURRENCY_OPTIONS}
        searchable
        searchPlaceholder="Buscar moneda..."
        selected={currency}
        onSelect={onChange}
        onClose={() => setOpen(false)}
      />
    </FormGroup>
  );
}

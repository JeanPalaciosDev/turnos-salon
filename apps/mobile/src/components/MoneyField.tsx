import { useState } from 'react';

import { FieldWithSuffix } from './forms';
import { SelectModal } from './modals';
import { CURRENCY_OPTIONS } from './modals/currencyOptions';

interface MoneyFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  currency: string;
  onCurrencyChange: (currency: string) => void;
  /** Monedas aceptadas por el negocio (la base primero). */
  accepted: string[];
  /** Título del selector de moneda. */
  title: string;
}

/** Opciones del selector: las aceptadas y, si ya no lo está, la moneda actual (no se pierde). */
function optionsFor(accepted: string[], currency: string) {
  const codes = currency && !accepted.includes(currency) ? [...accepted, currency] : accepted;
  return codes.map(
    (code) => CURRENCY_OPTIONS.find((o) => o.value === code) ?? { value: code, label: code }
  );
}

/**
 * Monto en dos partes: se escribe a la izquierda y la moneda se toca a la derecha para elegir
 * entre las monedas aceptadas del negocio. Con una sola opción, la moneda queda fija.
 */
export function MoneyField({
  value,
  onChangeText,
  currency,
  onCurrencyChange,
  accepted,
  title,
}: MoneyFieldProps) {
  const [open, setOpen] = useState(false);
  const options = optionsFor(accepted, currency);
  const canChange = options.length > 1;

  return (
    <>
      <FieldWithSuffix
        value={value}
        onChangeText={onChangeText}
        suffix={currency}
        placeholder="0,00"
        keyboardType="decimal-pad"
        onSuffixPress={canChange ? () => setOpen(true) : undefined}
        suffixAccessibilityLabel={`Moneda: ${currency}. Toca para cambiarla.`}
      />
      <SelectModal
        visible={open}
        title={title}
        options={options}
        selected={currency}
        onSelect={onCurrencyChange}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

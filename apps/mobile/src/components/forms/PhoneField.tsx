import { hasCountryCode } from '@turnos/core';

import { PHONE_WITHOUT_COUNTRY_HINT } from '../../lib/deviceContacts';
import { FormGroup } from './FormGroup';
import { FormHint } from './FormHint';
import { FormInput } from './FormInput';
import { FormLabel } from './FormLabel';

interface PhoneFieldProps {
  value: string;
  onChange: (value: string) => void;
}

/** Teléfono opcional, con el aviso cuando falta el código de país (F12). */
export function PhoneField({ value, onChange }: PhoneFieldProps) {
  return (
    <FormGroup>
      <FormLabel label="Teléfono" optional />
      <FormInput
        value={value}
        onChangeText={onChange}
        placeholder="Ej. 11 2345 6789"
        keyboardType="phone-pad"
      />
      {value.trim() && !hasCountryCode(value) ? <FormHint text={PHONE_WITHOUT_COUNTRY_HINT} /> : null}
    </FormGroup>
  );
}

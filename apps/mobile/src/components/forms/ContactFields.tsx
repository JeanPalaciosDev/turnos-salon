import { FormGroup } from './FormGroup';
import { FormInput } from './FormInput';
import { FormLabel } from './FormLabel';
import { PhoneField } from './PhoneField';

interface ContactFieldsProps {
  name: string;
  onNameChange: (value: string) => void;
  /** "Nombre del cliente", "Nombre del trabajador". */
  namePlaceholder: string;
  phone: string;
  onPhoneChange: (value: string) => void;
}

/** Nombre (obligatorio) y teléfono (opcional) de una persona: cliente o trabajador. */
export function ContactFields({
  name,
  onNameChange,
  namePlaceholder,
  phone,
  onPhoneChange,
}: ContactFieldsProps) {
  return (
    <>
      <FormGroup>
        <FormLabel label="Nombre" required />
        <FormInput value={name} onChangeText={onNameChange} placeholder={namePlaceholder} />
      </FormGroup>
      <PhoneField value={phone} onChange={onPhoneChange} />
    </>
  );
}

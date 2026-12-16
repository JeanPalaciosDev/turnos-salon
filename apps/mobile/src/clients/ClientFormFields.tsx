import { useCallback, useState } from 'react';

import { ContactFields, FormGroup, FormInput, FormLabel } from '../components/forms';
import type { ClientModel } from '../database';
import type { ClientDraft } from './clientRepository';

/**
 * La base no tiene columna email; el diseño lo pide, así que se guarda en `notes` como
 * "Email: …" hasta que se agregue una columna dedicada (ver README §11).
 */
function emailFromNotes(notes?: string): string {
  if (!notes) return '';
  const match = /^Email:\s*(.*)$/.exec(notes);
  return match ? match[1] : '';
}

/** Estado de los campos de cliente (alta y edición). */
export function useClientFormState() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  /** Precarga los campos con un cliente guardado. */
  const fill = useCallback((client: ClientModel) => {
    setName(client.name);
    setPhone(client.phone ?? '');
    setEmail(emailFromNotes(client.notes));
  }, []);

  const toDraft = (): ClientDraft => ({
    name,
    phone: phone.trim() || undefined,
    notes: email.trim() ? `Email: ${email.trim()}` : undefined,
  });

  return { name, setName, phone, setPhone, email, setEmail, fill, toDraft };
}

/** Nombre, teléfono y email de un cliente. */
export function ClientFormFields({ form }: { form: ReturnType<typeof useClientFormState> }) {
  return (
    <>
      <ContactFields
        name={form.name}
        onNameChange={form.setName}
        namePlaceholder="Nombre del cliente"
        phone={form.phone}
        onPhoneChange={form.setPhone}
      />
      <FormGroup>
        <FormLabel label="Email" optional />
        <FormInput
          value={form.email}
          onChangeText={form.setEmail}
          placeholder="cliente@correo.com"
          keyboardType="email-address"
        />
      </FormGroup>
    </>
  );
}

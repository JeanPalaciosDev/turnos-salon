import { router } from 'expo-router';

import { announceCreated } from '../../../src/appointments/pickerCreation';
import { useAuth } from '../../../src/auth/AuthProvider';
import { ClientFormFields, useClientFormState } from '../../../src/clients/ClientFormFields';
import { createClient } from '../../../src/clients/clientRepository';
import { Button } from '../../../src/components/atoms';
import { FormScreen } from '../../../src/components/forms';
import { SelectModal } from '../../../src/components/modals';
import { useContactImport } from '../../../src/lib/useContactImport';
import { useFormSubmit } from '../../../src/lib/useFormSubmit';

/** Pantalla 20 — Clientes, Nuevo (§8.6). Conectada a createClient. */
export default function ClientNewScreen() {
  const { profile, syncNow } = useAuth();
  const form = useClientFormState();
  const { busy, errors, submit } = useFormSubmit('No se pudo guardar el cliente.');

  const contacts = useContactImport((pickedName, pickedPhone) => {
    form.setName(pickedName);
    form.setPhone(pickedPhone);
  });

  const onSave = () =>
    submit(async () => {
      if (!profile) return;
      const { id } = await createClient(profile, form.toDraft());
      announceCreated('client', id);
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Nuevo cliente"
      errors={errors}
      submitLabel="Guardar cliente"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!profile}
      overlay={<SelectModal {...contacts.modalProps} />}
    >
      <Button
        variant="secondary"
        label="Importar desde contactos"
        onPress={() => void contacts.importContacts()}
      />
      <ClientFormFields form={form} />
    </FormScreen>
  );
}

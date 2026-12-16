import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { ClientFormFields, useClientFormState } from '../../../../src/clients/ClientFormFields';
import { getClient, updateClient } from '../../../../src/clients/clientRepository';
import { Button } from '../../../../src/components/atoms';
import { FormScreen } from '../../../../src/components/forms';
import { useFormSubmit } from '../../../../src/lib/useFormSubmit';

/** Clientes, Editar. Precarga con getClient; edita Nombre + Teléfono + Email(→notes). */
export default function ClientEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const form = useClientFormState();
  const [loaded, setLoaded] = useState(false);
  const { busy, errors, setErrors, submit } = useFormSubmit('No se pudo guardar el cliente.');
  const { fill } = form;

  useEffect(() => {
    if (!profile || !id) return;
    let alive = true;
    void getClient(profile, id)
      .then((c) => {
        if (!alive) return;
        fill(c);
        setLoaded(true);
      })
      .catch((e) => setErrors([e instanceof Error ? e.message : 'No se pudo cargar el cliente.']));
    return () => {
      alive = false;
    };
  }, [profile, id, fill, setErrors]);

  const onSave = () =>
    submit(async () => {
      if (!profile || !id) return;
      await updateClient(profile, id, form.toDraft());
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Editar cliente"
      errors={errors}
      submitLabel="Guardar cambios"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!loaded}
      secondaryActions={
        <Button
          variant="danger-ghost"
          label="Eliminar cliente"
          onPress={() => router.push(`/(app)/clients/${id}/delete`)}
        />
      }
    >
      <ClientFormFields form={form} />
    </FormScreen>
  );
}

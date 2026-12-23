import { useState } from 'react';
import { router } from 'expo-router';

import { announceCreated } from '../../../src/appointments/pickerCreation';
import { useAuth } from '../../../src/auth/AuthProvider';
import { Button } from '../../../src/components/atoms';
import { ContactFields, FormScreen } from '../../../src/components/forms';
import { SelectModal } from '../../../src/components/modals';
import { useContactImport } from '../../../src/lib/useContactImport';
import { useFormSubmit } from '../../../src/lib/useFormSubmit';
import { createWorker } from '../../../src/workers/workerRepository';
import { useBusinessCurrencies } from '../../../src/business/businessSettingsRepository';
import { useWorkerSalaryState, WorkerSalaryField } from '../../../src/workers/WorkerSalaryField';

/**
 * Pantalla 21 — Trabajadores, Nuevo (§8.6). Conectada a createWorker.
 * El diseño muestra Nombre + Teléfono, no comisión: se crea con comisión por
 * defecto (percentage 0) que el owner puede ajustar luego desde otra vista.
 */
export default function WorkerNewScreen() {
  const { profile, syncNow } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const salary = useWorkerSalaryState();
  const { baseCurrency, accepted } = useBusinessCurrencies(profile);
  const { busy, errors, submit } = useFormSubmit('No se pudo guardar el trabajador.');

  const contacts = useContactImport((pickedName, pickedPhone) => {
    setName(pickedName);
    setPhone(pickedPhone);
  });

  const onSave = () =>
    submit(async () => {
      if (!profile) return;
      const { id } = await createWorker(profile, {
        name,
        commissionType: 'percentage',
        commissionValue: 0,
        commissionCurrency: undefined,
        phone: phone.trim() || undefined,
        salary: baseCurrency ? salary.toDraft(baseCurrency) : null,
      });
      announceCreated('worker', id);
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Nuevo trabajador"
      errors={errors}
      submitLabel="Guardar trabajador"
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
      <ContactFields
        name={name}
        onNameChange={setName}
        namePlaceholder="Nombre del trabajador"
        phone={phone}
        onPhoneChange={setPhone}
      />
      <WorkerSalaryField salary={salary} baseCurrency={baseCurrency} accepted={accepted} />
    </FormScreen>
  );
}

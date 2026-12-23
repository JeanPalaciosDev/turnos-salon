import { router } from 'expo-router';

import { announceCreated } from '../../../src/appointments/pickerCreation';
import { useAuth } from '../../../src/auth/AuthProvider';
import { useBusinessCurrencies } from '../../../src/business/businessSettingsRepository';
import { FormScreen } from '../../../src/components/forms';
import { useFormSubmit } from '../../../src/lib/useFormSubmit';
import { createService } from '../../../src/services/serviceRepository';
import {
  ServiceFormFields,
  useServiceFormState,
} from '../../../src/services/ServiceFormFields';

/** Pantalla 7 — Servicios, Nuevo (§8.6). Conectada a createService. */
export default function ServiceNewScreen() {
  const { profile, syncNow } = useAuth();
  const form = useServiceFormState();
  // El precio parte en la moneda base (leída en vivo) y se puede cambiar a otra. Sin conocer la
  // base no se guarda (F5): los totales necesitan saber a qué moneda convertir.
  const { baseCurrency, accepted } = useBusinessCurrencies(profile);
  const { busy, errors, submit } = useFormSubmit('No se pudo guardar el servicio.');

  const onSave = () =>
    submit(async () => {
      if (!profile || !baseCurrency) return;
      const { id } = await createService(profile, form.toDraft(baseCurrency));
      announceCreated('service', id);
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Nuevo servicio"
      errors={errors}
      submitLabel="Guardar servicio"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!profile || !baseCurrency}
    >
      <ServiceFormFields form={form} baseCurrency={baseCurrency} accepted={accepted} />
    </FormScreen>
  );
}

import { router } from 'expo-router';

import { useAuth } from '../../../src/auth/AuthProvider';
import { useBusinessSettings } from '../../../src/business/businessSettingsRepository';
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
  // La moneda del servicio es siempre la moneda base del negocio (business_config),
  // leída en vivo para que refleje los ajustes sin depender de un fetch inicial.
  // El precio se guarda en la moneda base; sin conocerla no se guarda (F5).
  const currency = useBusinessSettings(profile)?.baseCurrency ?? '';
  const { busy, errors, submit } = useFormSubmit('No se pudo guardar el servicio.');

  const onSave = () =>
    submit(async () => {
      if (!profile || !currency) return;
      await createService(profile, form.toDraft(currency));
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
      submitDisabled={!profile || !currency}
    >
      <ServiceFormFields form={form} currency={currency} />
    </FormScreen>
  );
}

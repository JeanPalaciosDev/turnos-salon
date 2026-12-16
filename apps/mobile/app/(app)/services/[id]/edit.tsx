import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { useBusinessCurrencies } from '../../../../src/business/businessSettingsRepository';
import { Button } from '../../../../src/components/atoms';
import { FormScreen, ToggleRow } from '../../../../src/components/forms';
import { useFormSubmit } from '../../../../src/lib/useFormSubmit';
import {
  getService,
  setServiceActive,
  updateService,
} from '../../../../src/services/serviceRepository';
import {
  ServiceFormFields,
  useServiceFormState,
} from '../../../../src/services/ServiceFormFields';

/** Pantalla 7b — Servicios, Editar (§8.6). Conectada a getService/updateService. */
export default function ServiceEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const form = useServiceFormState();
  // El precio conserva la moneda guardada en el servicio, aunque la base haya cambiado; se puede
  // elegir otra. Sin conocer la base no se guarda (F5).
  const { baseCurrency, accepted } = useBusinessCurrencies(profile);
  const [isActive, setIsActive] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const { busy, errors, setErrors, submit } = useFormSubmit('No se pudo guardar el servicio.');
  const { fill } = form;

  useEffect(() => {
    if (!profile || !id) return;
    let alive = true;
    void getService(profile, id)
      .then((s) => {
        if (!alive) return;
        fill(s);
        setIsActive(s.isActive);
        setLoaded(true);
      })
      .catch((e) => setErrors([e instanceof Error ? e.message : 'No se pudo cargar el servicio.']));
    return () => {
      alive = false;
    };
  }, [profile, id, fill, setErrors]);

  const onSave = () =>
    submit(async () => {
      if (!profile || !id || !baseCurrency) return;
      await updateService(profile, id, form.toDraft(baseCurrency));
      await setServiceActive(profile, id, isActive);
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Editar servicio"
      errors={errors}
      submitLabel="Guardar cambios"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!loaded || !baseCurrency}
      secondaryActions={
        <Button
          variant="danger-ghost"
          label="Eliminar servicio"
          onPress={() => router.push(`/(app)/services/${id}/delete`)}
        />
      }
    >
      <ServiceFormFields form={form} baseCurrency={baseCurrency} accepted={accepted} />
      <ToggleRow label="Servicio activo" value={isActive} onValueChange={setIsActive} />
    </FormScreen>
  );
}

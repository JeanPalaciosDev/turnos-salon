import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import {
  type CommissionType,
  getWorker,
  updateWorker,
} from '../../../../src/workers/workerRepository';
import { Button } from '../../../../src/components/atoms';
import { ContactFields, FormScreen } from '../../../../src/components/forms';
import { useFormSubmit } from '../../../../src/lib/useFormSubmit';
import { useObservable } from '../../../../src/lib/useObservable';
import type { ServiceModel } from '../../../../src/database';
import { observeServices } from '../../../../src/services/serviceRepository';
import { WorkerServicesField } from '../../../../src/workers/WorkerServicesField';
import { useBusinessCurrencies } from '../../../../src/business/businessSettingsRepository';
import { useWorkerSalaryState, WorkerSalaryField } from '../../../../src/workers/WorkerSalaryField';

/**
 * Trabajadores, Editar. Precarga con getWorker; edita Nombre + Teléfono y
 * PRESERVA la comisión existente (el diseño no la muestra).
 */
export default function WorkerEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const salary = useWorkerSalaryState();
  const { fill: fillSalary } = salary;
  const { baseCurrency, accepted } = useBusinessCurrencies(profile);
  const services = useObservable(
    () => (profile ? observeServices(profile) : undefined),
    [profile?.id],
    [] as ServiceModel[],
  );
  const activeServices = services.filter((s) => s.isActive);
  const { busy, errors, setErrors, submit } = useFormSubmit('No se pudo guardar el trabajador.');
  // Comisión preservada del registro cargado.
  const commission = useRef<{ type: CommissionType; value: number; currency?: string }>({
    type: 'percentage',
    value: 0,
    currency: undefined,
  });

  useEffect(() => {
    if (!profile || !id) return;
    let alive = true;
    void getWorker(profile, id)
      .then((w) => {
        if (!alive) return;
        setName(w.name);
        setPhone(w.phone ?? '');
        setServiceIds(w.serviceIds);
        fillSalary(w);
        commission.current = {
          type: w.commissionType,
          value: w.commissionValue,
          currency: w.commissionCurrency,
        };
        setLoaded(true);
      })
      .catch((e) => setErrors([e instanceof Error ? e.message : 'No se pudo cargar el trabajador.']));
    return () => {
      alive = false;
    };
  }, [profile, id, setErrors, fillSalary]);

  const onSave = () =>
    submit(async () => {
      if (!profile || !id) return;
      await updateWorker(profile, id, {
        name,
        commissionType: commission.current.type,
        commissionValue: commission.current.value,
        commissionCurrency: commission.current.currency,
        phone: phone.trim() || undefined,
        // Solo los que siguen activos: un servicio desactivado no se ofrece.
        serviceIds: serviceIds.filter((sid) => activeServices.some((s) => s.id === sid)),
        // Sin conocer la base no se toca el salario guardado.
        salary: baseCurrency ? salary.toDraft(baseCurrency) : undefined,
      });
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Editar trabajador"
      errors={errors}
      submitLabel="Guardar cambios"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!loaded}
      secondaryActions={
        <>
          <Button
            variant="secondary"
            label="Configurar comisión"
            onPress={() => router.push(`/(app)/workers/${id}/commission`)}
            disabled={!loaded}
          />
          <Button
            variant="secondary"
            label="Vincular cuenta"
            onPress={() => router.push(`/(app)/workers/${id}/invite`)}
            disabled={!loaded}
          />
          <Button
            variant="danger-ghost"
            label="Eliminar trabajador"
            onPress={() => router.push(`/(app)/workers/${id}/delete`)}
          />
        </>
      }
    >
      <ContactFields
        name={name}
        onNameChange={setName}
        namePlaceholder="Nombre del trabajador"
        phone={phone}
        onPhoneChange={setPhone}
      />
      <WorkerServicesField services={activeServices} selected={serviceIds} onChange={setServiceIds} />
      <WorkerSalaryField salary={salary} baseCurrency={baseCurrency} accepted={accepted} />
    </FormScreen>
  );
}

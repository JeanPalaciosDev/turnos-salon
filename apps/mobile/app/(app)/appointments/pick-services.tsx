import { useState } from 'react';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeServices } from '../../../src/services/serviceRepository';
import type { ServiceModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { formatMoney } from '../../../src/lib/money';
import {
  getAppointmentDraft,
  patchAppointmentDraft,
} from '../../../src/appointments/appointmentDraft';
import { PickerScreen, ServiceOptionRow } from '../../../src/components/modals';

/** Concuerda el sustantivo con la cantidad: 1 servicio, 0 o 2+ servicios. */
function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Pantalla 17 — Buscador de servicios (§8.7). Multi-select, datos reales. */
export default function PickServicesModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState<string[]>(() => getAppointmentDraft().serviceIds);

  const services = useObservable(
    () => (profile ? observeServices(profile) : undefined),
    [profile?.id],
    [] as ServiceModel[],
  );

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const confirm = () => {
    const chosen = services.filter((s) => selected.includes(s.id));
    patchAppointmentDraft({
      serviceIds: chosen.map((s) => s.id),
      serviceNames: chosen.map((s) => s.name),
    });
  };

  return (
    <PickerScreen
      title="Servicios"
      subtitle={pluralize(selected.length, 'elegido', 'elegidos')}
      createLabel="Crear nuevo servicio"
      createHref="/(app)/services/new"
      confirmLabel={`Agregar ${pluralize(selected.length, 'servicio', 'servicios')}`}
      onConfirm={confirm}
    >
      {services.map((s) => (
        <ServiceOptionRow
          key={s.id}
          label={s.name}
          price={formatMoney(s.defaultPriceAmount, s.defaultPriceCurrency)}
          duration={`${s.durationMinutes} min`}
          selected={selected.includes(s.id)}
          onPress={() => toggle(s.id)}
        />
      ))}
    </PickerScreen>
  );
}

import { useEffect, useState } from 'react';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeServices } from '../../../src/services/serviceRepository';
import { getWorker } from '../../../src/workers/workerRepository';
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

  // Primero los servicios que hace el trabajador elegido (si tiene una lista); después el resto.
  const [workerServiceIds, setWorkerServiceIds] = useState<string[]>([]);
  useEffect(() => {
    const { workerId } = getAppointmentDraft();
    if (!profile || !workerId) return;
    let alive = true;
    getWorker(profile, workerId)
      .then((w) => alive && setWorkerServiceIds(w.serviceIds))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [profile]);
  const ordered = [
    ...services.filter((s) => workerServiceIds.includes(s.id)),
    ...services.filter((s) => !workerServiceIds.includes(s.id)),
  ];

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
      {ordered.map((s) => (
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

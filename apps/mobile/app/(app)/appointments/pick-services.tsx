import { useEffect, useState } from 'react';

import { useAuth } from '../../../src/auth/AuthProvider';
import { observeServices } from '../../../src/services/serviceRepository';
import { getWorker } from '../../../src/workers/workerRepository';
import type { ServiceModel } from '../../../src/database';
import { useObservable } from '../../../src/lib/useObservable';
import { serviceDurationLabel, servicePriceLabel } from '../../../src/services/serviceLabels';
import { matchesSearch } from '../../../src/lib/search';
import {
  getAppointmentDraft,
  setDraftServices,
  suggestedWorker,
} from '../../../src/appointments/appointmentDraft';
import { createdFirst, useCreatedInPicker } from '../../../src/appointments/pickerCreation';
import { PickerCreateRow, PickerScreen, ServiceOptionRow } from '../../../src/components/modals';

/** Concuerda el sustantivo con la cantidad: 1 elegido, 0 o 2+ elegidos. */
function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Pantalla 17 — Buscador de servicios (§8.7). Multi-select, datos reales. Los nuevos quedan a nombre
 * del último trabajador elegido, si los hace; un servicio con cobros no se puede desmarcar.
 */
export default function PickServicesModal() {
  const { profile } = useAuth();
  const [selected, setSelected] = useState<string[]>(() =>
    getAppointmentDraft().lines.map((l) => l.serviceId),
  );
  const [paid] = useState(() =>
    getAppointmentDraft().lines.flatMap((l) => (l.hasPayments ? l.serviceId : [])),
  );

  const services = useObservable(
    () => (profile ? observeServices(profile) : undefined),
    [profile?.id],
    [] as ServiceModel[],
  );

  // Si el trabajador elegido tiene una lista de servicios, se muestran solo esos (y los ya
  // elegidos); "Ver todos" abre el resto para una excepción.
  const [worker, setWorker] = useState<{ name: string; serviceIds: string[] } | null>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    const { workerId } = suggestedWorker();
    if (!profile || !workerId) return;
    let alive = true;
    getWorker(profile, workerId)
      .then((w) => alive && setWorker({ name: w.name, serviceIds: w.serviceIds }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [profile]);
  const [query, setQuery] = useState('');
  // Lo recién creado se suma a lo elegido, y sin una búsqueda que pueda ocultarlo.
  const createdIds = useCreatedInPicker('service', (id) => {
    setSelected((prev) => [...prev, id]);
    setQuery('');
  });
  const workerServiceIds = !showAll && worker ? worker.serviceIds : [];
  const restricted = workerServiceIds.length > 0;
  // La búsqueda se aplica sobre todo el catálogo; la lista del trabajador decide qué se ve y qué
  // queda detrás de "Ver todos". El filtro solo oculta filas: confirmar usa la lista completa.
  const matching = createdFirst(services, createdIds).filter((s) => matchesSearch(s.name, query));
  const visible = restricted
    ? matching.filter((s) =>
        [workerServiceIds, selected, createdIds].some((ids) => ids.includes(s.id)),
      )
    : matching;
  const hiddenCount = matching.length - visible.length;
  const chosen = services.filter((s) => selected.includes(s.id));
  const chosenCount = pluralize(chosen.length, 'elegido', 'elegidos');

  const toggle = (id: string) => {
    if (paid.includes(id)) return;
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const confirm = () => {
    const usual = worker?.serviceIds ?? [];
    setDraftServices(
      chosen.map((s) => ({
        id: s.id,
        name: s.name,
        priceAmount: s.defaultPriceAmount,
        currency: s.defaultPriceCurrency,
      })),
      (id) => usual.length === 0 || usual.includes(id),
    );
  };

  return (
    <PickerScreen
      title="Servicios"
      subtitle={restricted && worker ? `Los que hace ${worker.name} · ${chosenCount}` : chosenCount}
      createLabel="Crear nuevo servicio"
      createHref="/(app)/services/new"
      confirmLabel={`Confirmar ${pluralize(chosen.length, 'servicio', 'servicios')}`}
      canConfirm={chosen.length > 0}
      emptyLabel="Elige al menos un servicio"
      onConfirm={confirm}
      search={{
        query,
        onQueryChange: setQuery,
        placeholder: 'Buscar servicios...',
        noResults: services.length > 0 && matching.length === 0,
      }}
    >
      {visible.map((s) => (
        <ServiceOptionRow
          key={s.id}
          label={s.name}
          price={servicePriceLabel(s.defaultPriceAmount, s.defaultPriceCurrency)}
          duration={
            paid.includes(s.id)
              ? 'Con cobros: no se puede quitar'
              : serviceDurationLabel(s.durationMinutes)
          }
          selected={selected.includes(s.id)}
          isNew={createdIds.includes(s.id)}
          onPress={() => toggle(s.id)}
        />
      ))}
      {hiddenCount > 0 ? (
        <PickerCreateRow
          icon="…"
          label={`Ver todos los servicios (${hiddenCount} más)`}
          onPress={() => setShowAll(true)}
        />
      ) : null}
    </PickerScreen>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { AppointmentStatus } from '@turnos/core';

import { useAuth } from '../../src/auth/AuthProvider';
import {
  observeAppointmentsForDay,
  setAppointmentStatus,
} from '../../src/appointments/appointmentRepository';
import { resetAppointmentDraft } from '../../src/appointments/appointmentDraft';
import { observeClients } from '../../src/clients/clientRepository';
import { observeWorkers } from '../../src/workers/workerRepository';
import { observeServiceCatalog } from '../../src/services/serviceRepository';
import type {
  AppointmentModel,
  ClientModel,
  ServiceModel,
  WorkerModel,
} from '../../src/database/models';
import { useObservable } from '../../src/lib/useObservable';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import {
  addDays,
  dateToIso,
  nowHm,
  startOfWeek,
  todayIso as todayIsoInZone,
  weekdayIndex,
} from '../../src/lib/clock';
import { AppScreen } from '../../src/components/AppScreen';
import { SyncNotice } from '../../src/components/lists';
import { FabButton } from '../../src/components/atoms';
import {
  DaySelectorRow,
  StatusPopover,
  WeekEmptyState,
  WeekList,
  WeekNav,
  type AppointmentCardStatus,
} from '../../src/components/agenda';
import { createStyles } from '../../src/theme';

const DAY_NAMES = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'];
const FULL_DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Mapea el status de dominio (6 estados) al del AppointmentCard (color). */
function toCardStatus(status: string): AppointmentCardStatus {
  switch (status) {
    // 'created' y 'in_progress' compartían el color 'active', así que dos de los
    // seis estados eran indistinguibles. 'created' pasa al token confirmed
    // (verde salvia), que estaba sin usar.
    case 'created':
      return 'confirmed';
    case 'in_progress':
      return 'active';
    case 'pending':
      return 'pending';
    case 'done':
      return 'done';
    case 'no_show':
      return 'noshow';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'confirmed';
  }
}

/** Pantalla 11 — Agenda semanal (§8.4). Conectada a datos reales. */
export default function AgendaScreen() {
  const { profile, requestSync, syncNow, syncStatus } = useAuth();
  // Turno cuyo estado se está cambiando desde el popover de la agenda.
  const [statusTarget, setStatusTarget] = useState<{
    id: string;
    status: AppointmentStatus;
    subtitle: string;
  } | null>(null);

  // Al abrir la agenda se pide un pull; los turnos se actualizan solos al llegar los datos.
  useFocusEffect(
    useCallback(() => {
      requestSync();
    }, [requestSync])
  );
  const timeZone = useBusinessTimezone(profile);
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const target = useMemo(() => {
    if (!dateParam || !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) return undefined;
    const [y, m, d] = dateParam.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [dateParam]);
  const [weekOffset, setWeekOffset] = useState(() =>
    target
      ? Math.round(
          (startOfWeek(target).getTime() - startOfWeek(new Date()).getTime()) / (7 * 86400000),
        )
      : 0,
  );
  const [selectedIndex, setSelectedIndex] = useState(() =>
    target ? target.getDay() : weekdayIndex(timeZone),
  );

  useEffect(() => {
    if (!target) return;
    setWeekOffset(
      Math.round(
        (startOfWeek(target).getTime() - startOfWeek(new Date()).getTime()) / (7 * 86400000),
      ),
    );
    setSelectedIndex(target.getDay());
  }, [target]);
  const styles = useStyles();

  const weekStart = useMemo(() => {
    const base = startOfWeek(new Date());
    return addDays(base, weekOffset * 7);
  }, [weekOffset]);

  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(weekStart, i);
        return { date: d, dayName: DAY_NAMES[i], dayNumber: d.getDate() };
      }),
    [weekStart],
  );

  const selectedDate = dateToIso(days[selectedIndex]?.date ?? weekStart);
  const first = days[0].date;
  const last = days[6].date;
  const title = `${first.getDate()} ${MONTHS[first.getMonth()]} – ${last.getDate()} ${MONTHS[last.getMonth()]} ${last.getFullYear()}`;

  const todayIso = todayIsoInZone(timeZone);
  const todayIndex = days.findIndex((d) => dateToIso(d.date) === todayIso);

  const appointments = useObservable(
    () => (profile ? observeAppointmentsForDay(profile, selectedDate) : undefined),
    [profile?.id, selectedDate],
    [] as AppointmentModel[],
  );

  // Clientes, trabajadores y servicios solo los puede leer el dueño (los repositorios lo
  // exigen). El trabajador ve nombres de respaldo, igual que en su pantalla de inicio.
  // El trabajador solo consulta: sin crear turnos y sin abrir el detalle. Sus turnos
  // ya llegan filtrados por observeAppointmentsForDay.
  const isWorker = profile?.role === 'worker';
  const isOwner = profile?.role === 'owner';
  const clients = useObservable(
    () => (profile ? observeClients(profile) : undefined),
    [profile?.id],
    [] as ClientModel[],
  );
  const workers = useObservable(
    () => (profile && isOwner ? observeWorkers(profile) : undefined),
    [profile?.id, isOwner],
    [] as WorkerModel[],
  );
  const services = useObservable(
    () => (profile ? observeServiceCatalog(profile) : undefined),
    [profile?.id],
    [] as ServiceModel[],
  );

  const clientNames = useMemo(
    () => new Map(clients.map((c) => [c.id, c.name])),
    [clients],
  );
  const workerNames = useMemo(
    () => new Map(workers.map((w) => [w.id, w.name])),
    [workers],
  );
  const serviceNames = useMemo(
    () => new Map(services.map((s) => [s.id, s.name])),
    [services],
  );

  const items = appointments.map((a) => ({
    id: a.id,
    time: a.startTime,
    endTime: a.endTime,
    clientName: clientNames.get(a.clientId) ?? 'Cliente',
    serviceName: a.serviceId ? serviceNames.get(a.serviceId) ?? '' : '',
    // El trabajador ya sabe que los turnos son suyos: no mostramos "Sin asignar" ni su propio nombre.
    workerName: isWorker
      ? undefined
      : a.workerId
        ? workerNames.get(a.workerId) ?? 'Sin asignar'
        : 'Sin asignar',
    status: toCardStatus(a.status),
  }));

  const selDate = days[selectedIndex]?.date ?? new Date();
  const isToday = dateToIso(selDate) === todayIso;
  // Nuevo turno abre con la fecha que se ve en la agenda.
  const openNewAppointment = () => {
    resetAppointmentDraft({ date: dateToIso(selDate) });
    router.push('/(app)/appointments/new');
  };
  // Solo el owner cambia estados (canEditAppointment); el trabajador no ve el popover.
  const onSelectStatus = async (value: AppointmentStatus) => {
    const target = statusTarget;
    if (!profile || !target) return;
    try {
      await setAppointmentStatus(profile, target.id, value);
      // syncNow (no requestSync): requestSync se omite si hubo sync hace <10 s y el cambio quedaría sin subir.
      await syncNow();
    } catch (e) {
      Alert.alert('No se pudo cambiar el estado', e instanceof Error ? e.message : undefined);
    }
  };
  const dayLabel = FULL_DAY_NAMES[selDate.getDay()] + ' ' + selDate.getDate() + (isToday ? ' · hoy' : '');

  const nowIndex = useMemo(() => {
    if (!isToday) {
      return undefined;
    }
    const currentTime = nowHm(timeZone);
    const upcoming = items.findIndex((item) => item.time > currentTime);
    return upcoming === -1 ? items.length : upcoming;
  }, [isToday, items, timeZone]);

  return (
    <AppScreen
      footer={
        isWorker ? undefined : (
          <View style={styles.footer}>
            <FabButton inline onPress={openNewAppointment} />
          </View>
        )
      }
    >
      <View style={styles.container}>
        <SyncNotice />
        <WeekNav
          title={title}
          onPrev={() => setWeekOffset((o) => o - 1)}
          onNext={() => setWeekOffset((o) => o + 1)}
          onCalendar={() => router.push('/(app)/appointments/pick-date')}
          onReload={() => void syncNow()}
          reloading={syncStatus === 'syncing'}
        />
        <DaySelectorRow
          days={days.map((d) => ({ dayName: d.dayName, dayNumber: d.dayNumber }))}
          selectedIndex={selectedIndex}
          todayIndex={todayIndex >= 0 ? todayIndex : undefined}
          onSelect={setSelectedIndex}
        />
        <Text style={styles.dayLabel}>{dayLabel}</Text>
        {items.length > 0 ? (
          <View style={styles.list}>
            <WeekList
              items={items}
              onItemPress={(id) => {
                if (!isWorker) router.push(`/(app)/appointments/${id}`);
              }}
              onStatusPress={
                isOwner
                  ? (id) => {
                      const appt = appointments.find((a) => a.id === id);
                      if (!appt) return;
                      const client = clientNames.get(appt.clientId) ?? 'Cliente';
                      setStatusTarget({
                        id,
                        status: appt.status as AppointmentStatus,
                        subtitle: `${client} · ${appt.startTime}–${appt.endTime}`,
                      });
                    }
                  : undefined
              }
              nowIndex={nowIndex}
            />
          </View>
        ) : (
          <WeekEmptyState />
        )}
        <StatusPopover
          visible={statusTarget !== null}
          subtitle={statusTarget?.subtitle ?? ''}
          current={statusTarget?.status ?? 'created'}
          onSelect={onSelectStatus}
          onClose={() => setStatusTarget(null)}
        />
      </View>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  container: { flex: 1 },
  dayLabel: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
    paddingHorizontal: t.spacing.md,
    paddingTop: t.spacing.md,
    paddingBottom: t.spacing.sm,
  },
  list: { flex: 1, paddingHorizontal: t.spacing.md, paddingTop: t.spacing.sm },
  // Barra inferior: el botón "+" a la derecha; la lista termina justo encima.
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.sm,
  },
}));

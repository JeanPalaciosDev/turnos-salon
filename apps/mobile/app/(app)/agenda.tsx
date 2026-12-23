import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { type AppointmentStatus, canWorkerSetStatus } from '@turnos/core';

import { useAuth } from '../../src/auth/AuthProvider';
import { observeAppointmentsForDay } from '../../src/appointments/appointmentRepository';
import {
  linesByAppointment,
  observeAppointmentServices,
} from '../../src/appointments/appointmentServiceRepository';
import { resetAppointmentDraft } from '../../src/appointments/appointmentDraft';
import { useAppointmentStatusChange } from '../../src/appointments/useAppointmentStatusChange';
import { formatTimeRange, hasOpenEnd } from '../../src/appointments/timeRange';
import { observeClients } from '../../src/clients/clientRepository';
import { observeWorkers } from '../../src/workers/workerRepository';
import { observeServiceCatalog } from '../../src/services/serviceRepository';
import type {
  AppointmentModel,
  AppointmentServiceModel,
  ClientModel,
  ServiceModel,
  WorkerModel,
} from '../../src/database';
import { useObservable } from '../../src/lib/useObservable';
import { useFormatTime } from '../../src/lib/hourFormat';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import {
  addDays,
  dateToIso,
  nowHm,
  startOfWeek,
  todayDate,
  todayIso as todayIsoInZone,
  weekdayIndex,
} from '../../src/lib/clock';
import { AppScreen } from '../../src/components';
import { FabButton } from '../../src/components/atoms';
import { Calendar, ModalPanel } from '../../src/components/modals';
import {
  DaySelectorRow,
  StatusPopover,
  WeekEmptyState,
  WeekList,
  WeekNav,
} from '../../src/components/agenda';
import { toAppointmentStatus } from '../../src/appointments/status';
import { createStyles } from '../../src/theme';

const DAY_NAMES = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'];
const FULL_DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Semanas entre la semana de `date` y la de hoy (negativo hacia el pasado). */
function weekOffsetFor(date: Date, timeZone: string | undefined): number {
  return Math.round(
    (startOfWeek(date).getTime() - startOfWeek(todayDate(timeZone)).getTime()) / (7 * 86400000),
  );
}

/** Pantalla 11 — Agenda semanal (§8.4). Conectada a datos reales. */
export default function AgendaScreen() {
  const { profile, syncNow, syncStatus } = useAuth();
  // Turno cuyo estado se está cambiando desde el popover de la agenda.
  const [statusTarget, setStatusTarget] = useState<{
    id: string;
    status: AppointmentStatus;
    subtitle: string;
    isShared: boolean;
  } | null>(null);
  // El trabajador cambia por RPC y sin cancelar; finalizar sin cobro pide confirmación.
  const { changeStatus, confirmModal } = useAppointmentStatusChange();
  const timeZone = useBusinessTimezone(profile);
  const formatTime = useFormatTime();
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const target = useMemo(() => {
    if (!dateParam || !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) return undefined;
    const [y, m, d] = dateParam.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [dateParam]);
  const [weekOffset, setWeekOffset] = useState(() => (target ? weekOffsetFor(target, timeZone) : 0));
  const [selectedIndex, setSelectedIndex] = useState(() =>
    target ? target.getDay() : weekdayIndex(timeZone),
  );
  // Calendario de la agenda: elige el día que se ve (no toca el borrador del formulario de turno).
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarDate, setCalendarDate] = useState<Date | undefined>(undefined);

  const goToDate = useCallback(
    (date: Date) => {
      setWeekOffset(weekOffsetFor(date, timeZone));
      setSelectedIndex(date.getDay());
    },
    [timeZone],
  );

  useEffect(() => {
    if (target) goToDate(target);
  }, [target, goToDate]);
  const styles = useStyles();

  const weekStart = useMemo(() => {
    const base = startOfWeek(todayDate(timeZone));
    return addDays(base, weekOffset * 7);
  }, [weekOffset, timeZone]);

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

  const clientsById = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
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

  // Todos los servicios del día, con quién hace cada uno.
  const appointmentIds = appointments.map((a) => a.id);
  const serviceRows = useObservable(
    () => (profile ? observeAppointmentServices(profile, appointmentIds) : undefined),
    [profile?.id, appointmentIds.join()],
    [] as AppointmentServiceModel[],
  );
  const serviceRowsById = useMemo(() => linesByAppointment(serviceRows), [serviceRows]);
  const cardLines = (a: AppointmentModel) => {
    const rows: Pick<AppointmentServiceModel, 'serviceId' | 'workerId'>[] =
      serviceRowsById.get(a.id) ?? [{ serviceId: a.serviceId ?? '', workerId: a.workerId }];
    return rows.map((row) => {
      const workerId = row.workerId ?? a.workerId;
      return {
        serviceName: serviceNames.get(row.serviceId) ?? '',
        // El trabajador ya sabe que los servicios son suyos: no mostramos su propio nombre.
        workerName: isWorker
          ? undefined
          : workerId
            ? (workerNames.get(workerId) ?? 'Trabajador no disponible')
            : 'Sin asignar',
      };
    });
  };

  const items = appointments.map((a) => ({
    id: a.id,
    time: a.startTime,
    // Sin duración fija (fin = inicio): la tarjeta muestra solo la hora de inicio.
    endTime: hasOpenEnd(a.startTime, a.endTime) ? undefined : a.endTime,
    clientName: clientsById.get(a.clientId)?.name ?? 'Cliente',
    clientPhone: clientsById.get(a.clientId)?.phone,
    lines: cardLines(a),
    shared: a.isShared,
    status: toAppointmentStatus(a.status),
  }));

  const selDate = days[selectedIndex]?.date ?? todayDate(timeZone);
  const isToday = dateToIso(selDate) === todayIso;
  // Nuevo turno abre con la fecha que se ve en la agenda.
  const openNewAppointment = () => {
    resetAppointmentDraft({ date: dateToIso(selDate) });
    router.push('/(app)/appointments/new');
  };
  const onSelectStatus = async (value: AppointmentStatus) => {
    if (statusTarget) await changeStatus(statusTarget.id, statusTarget.status, value);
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
        <WeekNav
          title={title}
          onPrev={() => setWeekOffset((o) => o - 1)}
          onNext={() => setWeekOffset((o) => o + 1)}
          onCalendar={() => {
            setCalendarDate(selDate);
            setCalendarOpen(true);
          }}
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
                (id) => {
                  const appt = appointments.find((a) => a.id === id);
                  if (!appt) return;
                  const client = clientsById.get(appt.clientId)?.name ?? 'Cliente';
                  setStatusTarget({
                    id,
                    status: appt.status,
                    isShared: appt.isShared,
                    subtitle: `${client} · ${formatTimeRange(appt.startTime, appt.endTime, formatTime)}`,
                  });
                }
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
          onSelect={(status) => void onSelectStatus(status)}
          onClose={() => setStatusTarget(null)}
          canSelect={(status) =>
            !isWorker || (statusTarget !== null && canWorkerSetStatus(statusTarget, status))
          }
          note={
            isWorker && statusTarget?.isShared
              ? 'Es un turno compartido: solo el dueño lo finaliza.'
              : undefined
          }
        />
        {confirmModal}
      </View>
      <ModalPanel visible={calendarOpen} onClose={() => setCalendarOpen(false)} placement="center">
        <Calendar
          selected={calendarDate}
          onSelect={setCalendarDate}
          allowPast={true}
          todayIso={todayIso}
          onCancel={() => setCalendarOpen(false)}
          onConfirm={() => {
            if (calendarDate) goToDate(calendarDate);
            setCalendarOpen(false);
          }}
        />
      </ModalPanel>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  container: { flex: 1 },
  dayLabel: {
    ...t.typeScale.h3,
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

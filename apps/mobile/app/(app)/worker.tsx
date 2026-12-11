import {useMemo, useState} from 'react';
import {Alert, Pressable, Text, View} from 'react-native';
import {router} from 'expo-router';
import {DateTime} from 'luxon';

import {useAuth} from '../../src/auth/AuthProvider';
import {
  AppointmentOfflineError,
  COMPLETABLE_STATUSES,
  completeOwnAppointment,
  observeAppointmentsForDay,
  setOwnAppointmentStatus,
} from '../../src/appointments/appointmentRepository';
import type {AppointmentModel, ClientModel, ServiceModel} from '../../src/database';
import {observeClients} from '../../src/clients/clientRepository';
import {observeServiceCatalog} from '../../src/services/serviceRepository';
import {useObservable} from '../../src/lib/useObservable';
import {useBusinessTimezone} from '../../src/lib/businessConfig';
import {todayIso} from '../../src/lib/clock';
import {AppScreen} from '../../src/components';
import {Button, NavIcon} from '../../src/components/atoms';
import {HomeHeader} from '../../src/components/detail';
import {AppointmentCard, StatusPopover, toCardStatus} from '../../src/components/agenda';
import type {AppointmentStatus} from '@turnos/core';
import {SyncNotice} from '../../src/components/lists';
import {createStyles, useTheme} from '../../src/theme';

/**
 * Inicio del trabajador: lista de sus turnos de hoy. El nombre del cliente sale de
 * los clientes que el pull le envía (solo los de sus turnos, sin teléfono ni notas).
 */
export default function WorkerHomeScreen() {
  const {profile, syncNow, syncStatus} = useAuth();
  const timeZone = useBusinessTimezone(profile);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const styles = useStyles();
  const {palette} = useTheme();

  const appointments = useObservable(
    () => (profile ? observeAppointmentsForDay(profile, todayIso(timeZone)) : undefined),
    [profile?.id, timeZone],
    [] as AppointmentModel[],
  );
  const clients = useObservable(
    () => (profile ? observeClients(profile) : undefined),
    [profile?.id],
    [] as ClientModel[],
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
  const serviceById = useMemo(
    () => new Map(services.map((s) => [s.id, s])),
    [services],
  );
  const todayLabel = useMemo(() => {
    const raw = DateTime.now().setLocale('es').setZone(timeZone).toLocaleString({
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [timeZone]);

  const [statusTarget, setStatusTarget] = useState<{
    id: string;
    status: AppointmentStatus;
    subtitle: string;
  } | null>(null);

  // Próximo turno abierto del día (creado, pendiente o en curso); es el que se marca completado.
  const next = useMemo(
    () => appointments.find((a) => COMPLETABLE_STATUSES.includes(a.status)),
    [appointments],
  );
  const pendingCount = appointments.filter((a) => COMPLETABLE_STATUSES.includes(a.status)).length;

  // Cambio de estado desde la tarjeta (mismo popover y RPC que la agenda).
  const onSelectStatus = async (value: AppointmentStatus) => {
    if (!profile || !statusTarget) return;
    try {
      await setOwnAppointmentStatus(profile, statusTarget.id, value);
      await syncNow();
    } catch (e) {
      Alert.alert('No se pudo cambiar el estado', e instanceof Error ? e.message : undefined);
    }
  };

  const runComplete = async () => {
    if (!profile || !next) return;
    setBusy(true);
    setMsg(null);
    try {
      await completeOwnAppointment(profile, next.id);
      await syncNow();
      setMsg('Turno marcado como completado.');
    } catch (e) {
      if (e instanceof AppointmentOfflineError) setMsg(e.message);
      else setMsg(e instanceof Error ? e.message : 'No se pudo completar el turno.');
    } finally {
      setBusy(false);
    }
  };

  // Pide confirmación con el turno concreto: marcar completado cambia datos.
  const onComplete = () => {
    if (!next) return;
    const client = clientNames.get(next.clientId) ?? 'Cliente';
    Alert.alert(
      'Marcar turno como completado',
      `${next.startTime} · ${client}`,
      [
        {text: 'Cancelar', style: 'cancel'},
        {text: 'Marcar completado', onPress: () => void runComplete()},
      ],
    );
  };

  const summary =
    appointments.length === 0
      ? null
      : pendingCount > 0
        ? `${pendingCount} ${pendingCount === 1 ? 'turno pendiente' : 'turnos pendientes'} hoy`
        : 'Todos tus turnos de hoy están completados';

  return (
    <AppScreen>
      <View style={styles.container}>
        <SyncNotice />
        <HomeHeader greeting="Hoy" subgreeting={todayLabel} />

        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Turnos de hoy</Text>
          <View style={styles.sectionActions}>
            <Pressable
              onPress={() => void syncNow()}
              disabled={syncStatus === 'syncing'}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Recargar desde el servidor"
            >
              <NavIcon name="reload" size={20} color={palette.textMuted} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/(app)/agenda')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Ver mi agenda"
            >
              <Text style={styles.agendaLink}>Mi agenda ›</Text>
            </Pressable>
          </View>
        </View>

        {summary ? <Text style={styles.summary}>{summary}</Text> : null}

        {appointments.length > 0 ? (
          <View style={styles.list}>
            {appointments.map((a) => {
              const service = a.serviceId ? serviceById.get(a.serviceId) : undefined;
              const serviceName = service
                ? `${service.name} · ${service.durationMinutes} min`
                : '';
              return (
                <View key={a.id} style={styles.card}>
                  <AppointmentCard
                    time={a.startTime}
                    endTime={a.endTime}
                    clientName={clientNames.get(a.clientId) ?? 'Cliente'}
                    serviceName={serviceName}
                    status={toCardStatus(a.status)}
                    onStatusPress={() =>
                      setStatusTarget({
                        id: a.id,
                        status: a.status as AppointmentStatus,
                        subtitle: `${clientNames.get(a.clientId) ?? 'Cliente'} · ${a.startTime}–${a.endTime}`,
                      })
                    }
                  />
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No tienes turnos para hoy.</Text>
          </View>
        )}

        <StatusPopover
          visible={statusTarget !== null}
          subtitle={statusTarget?.subtitle ?? ''}
          current={statusTarget?.status ?? 'created'}
          onSelect={onSelectStatus}
          onClose={() => setStatusTarget(null)}
          allowCancel={false}
        />

        <View style={styles.footer}>
          {next ? (
            <Button
              variant="secondary"
              label={busy ? 'Marcando…' : 'Marcar próximo turno completado'}
              onPress={onComplete}
              disabled={busy}
            />
          ) : null}
          {msg ? <Text style={styles.msg}>{msg}</Text> : null}
        </View>
      </View>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  container: {flex: 1},
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.lg,
    paddingBottom: t.spacing.sm,
  },
  sectionTitle: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  agendaLink: {
    fontSize: t.typeScale.body.fontSize,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.brandPrimary,
  },
  summary: {
    paddingHorizontal: t.spacing.xl,
    paddingBottom: t.spacing.sm,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  list: {paddingHorizontal: t.spacing.xl, gap: t.spacing.sm},
  card: {},
  footer: {paddingHorizontal: t.spacing.xl, paddingTop: t.spacing.lg, gap: t.spacing.sm},
  msg: {
    fontSize: t.typeScale.small.fontSize,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  empty: {padding: t.spacing.xxl, alignItems: 'center'},
  emptyText: {
    fontSize: t.typeScale.body.fontSize,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
    textAlign: 'center',
  },
}));

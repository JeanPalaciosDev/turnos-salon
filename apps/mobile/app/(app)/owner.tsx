import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { DateTime } from 'luxon';

import { useAuth } from '../../src/auth/AuthProvider';
import {
  observeAppointmentsForDay,
  observeUpcomingAppointments,
} from '../../src/appointments/appointmentRepository';
import type { AppointmentModel } from '../../src/database';
import { useObservable } from '../../src/lib/useObservable';
import { useBusinessTimezone, useCommissionsEnabled } from '../../src/lib/businessConfig';
import { nowHm, todayIso as todayIsoInZone } from '../../src/lib/clock';
import { AppScreen } from '../../src/components';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import { StatCard, SyncNotice } from '../../src/components/lists';
import { NavIcon, type NavIconName } from '../../src/components/atoms';
import { createStyles } from '../../src/theme';

function formatTodayDate(timeZone?: string): string {
  const base = DateTime.now().setLocale('es');
  const dt = timeZone ? base.setZone(timeZone) : base;
  const raw = dt.toLocaleString({ weekday: 'long', day: 'numeric', month: 'long' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Próximo turno pendiente desde ahora: "15:30" si es hoy, "Vie 27 · 10:00" otro día.
 * Los turnos llegan ordenados por fecha y hora.
 */
function nextTurnLabel(upcoming: AppointmentModel[], today: string, nowHM: string): string {
  const next = upcoming.find(
    (a) => a.date > today || (a.date === today && a.startTime > nowHM),
  );
  if (!next) return '—';
  if (next.date === today) return next.startTime;
  const day = DateTime.fromISO(next.date).setLocale('es').toFormat('ccc d');
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${next.startTime}`;
}

type QuickLink = { label: string; icon: NavIconName; href: string };

function buildQuickLinks(commissionsEnabled: boolean): QuickLink[] {
  const links: QuickLink[] = [
    { label: 'Agenda', icon: 'calendar-outline', href: '/(app)/agenda' },
    { label: 'Servicios', icon: 'cut-outline', href: '/(app)/services' },
    { label: 'Trabajadores', icon: 'people-outline', href: '/(app)/workers' },
    { label: 'Clientes', icon: 'person-circle-outline', href: '/(app)/clients' },
  ];
  if (commissionsEnabled) {
    links.push({ label: 'Comisiones', icon: 'cash-outline', href: '/(app)/commissions' });
  }
  links.push({ label: 'Cierre del día', icon: 'checkmark-done-outline', href: '/(app)/day-closing' });
  links.push({ label: 'Estadísticas', icon: 'stats-chart-outline', href: '/(app)/stats' });
  links.push({ label: 'Ajustes', icon: 'settings-outline', href: '/(app)/settings' });
  return links;
}

/** Pantalla 4 — Principal Owner (§8.2). */
export default function OwnerHomeScreen() {
  const { profile } = useAuth();
  const timeZone = useBusinessTimezone(profile);
  const commissionsEnabled = useCommissionsEnabled(profile);
  const styles = useStyles();

  const today = useMemo(() => todayIsoInZone(timeZone), [timeZone]);
  const appointments = useObservable(
    () => (profile ? observeAppointmentsForDay(profile, today) : undefined),
    [profile?.id, today],
    [] as AppointmentModel[],
  );

  const upcoming = useObservable(
    () => (profile ? observeUpcomingAppointments(profile, today) : undefined),
    [profile?.id, today],
    [] as AppointmentModel[],
  );

  const active = appointments.filter(a => a.status !== 'cancelled');

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <SyncNotice />
        <HomeHeader greeting="Hoy" subgreeting={formatTodayDate(timeZone)} />

        <View style={styles.stats}>
          <View style={styles.statCol}>
            <StatCard
              label="Turnos hoy"
              value={String(active.length)}
              onPress={() => router.push('/(app)/agenda')}
            />
          </View>
          <View style={styles.statCol}>
            <StatCard
              label="Próximo turno"
              value={nextTurnLabel(upcoming, today, nowHm(timeZone))}
              onPress={() => router.push('/(app)/agenda')}
            />
          </View>
        </View>

        <SectionHeading title="Accesos" />
        <QuickLinks links={buildQuickLinks(commissionsEnabled)} />
      </ScrollView>
    </AppScreen>
  );
}

function QuickLinks({ links }: { links: QuickLink[] }) {
  const styles = useLinkStyles();

  return (
    <View style={styles.list}>
      {links.map((item) => (
        <Pressable
          key={item.href}
          onPress={() => router.push(item.href)}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          accessibilityRole="button"
        >
          <View style={styles.icon}>
            <NavIcon name={item.icon} size={24} />
          </View>
          <Text style={styles.label}>{item.label}</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  stats: {
    flexDirection: 'row',
    gap: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
  },
  statCol: { flex: 1 },
}));

const useLinkStyles = createStyles((t) => ({
  list: {
    borderTopWidth: 1,
    borderTopColor: t.palette.borderSubtle,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSurface,
  },
  rowPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  icon: {
    fontSize: 18,
    lineHeight: 22,
    width: 24,
    textAlign: 'center',
  },
  label: {
    flex: 1,
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textPrimary,
  },
  chevron: {
    fontSize: 18,
    lineHeight: 22,
    color: t.palette.textMuted,
  },
}));

import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { averageNetChange } from '@turnos/core';

import { useAuth } from '../../src/auth/AuthProvider';
import { AppScreen } from '../../src/components';
import { WeekNav } from '../../src/components/agenda';
import { LinkText } from '../../src/components/atoms';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import { FormHint } from '../../src/components/forms';
import { FilterBar, StatRow, SummaryCard } from '../../src/components/lists';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import { WEEKDAY_NAMES } from '../../src/lib/clock';
import { openWhatsApp } from '../../src/lib/contactLinks';
import { formatMoney } from '../../src/lib/money';
import { useMonthPeriod } from '../../src/lib/useMonthPeriod';
import { loadStats, type StatsView } from '../../src/stats/statsRepository';
import { createStyles } from '../../src/theme';

/** Opciones del umbral de "no vuelven", en días. */
const INACTIVE_OPTIONS = ['30 días', '45 días', '60 días', '90 días'];

const percent = (ratio: number) => `${Math.round(ratio * 100)} %`;

/**
 * Estadísticas del dueño (spec cierre-del-dia, fase 3, R9 y R10). Por mes. Las cifras de los
 * cierres usan las tasas congeladas de cada día; las de turnos y cobros, las tasas actuales.
 */
export default function StatsScreen() {
  const { profile } = useAuth();
  const timeZone = useBusinessTimezone(profile);
  const styles = useStyles();
  const month = useMonthPeriod(timeZone);
  const [inactive, setInactive] = useState(INACTIVE_OPTIONS[1] ?? '45 días');
  const [data, setData] = useState<StatsView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { period, previous, today } = month;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (profile?.role !== 'owner') return;
      loadStats(profile, { period, previous, today, inactiveDays: Number.parseInt(inactive, 10) })
        .then((result) => {
          if (!active) return;
          setData(result);
          setError(null);
        })
        .catch((e: unknown) => {
          if (active) setError(e instanceof Error ? e.message : 'No se pudieron cargar las estadísticas.');
        });
      return () => {
        active = false;
      };
    }, [profile, period, previous, today, inactive]),
  );

  if (profile && profile.role !== 'owner') {
    return <Redirect href="/(app)/agenda" />;
  }

  const base = data?.base_currency ?? '';
  const money = (amount: number) => (base ? formatMoney(amount, base) : '—');
  const c = data?.closings;
  const change = data ? averageNetChange(data.closings, data.previous) : null;
  const a = data?.appointments;

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <HomeHeader
          greeting="Estadísticas"
          subgreeting={c ? `${c.days} ${c.days === 1 ? 'día cerrado' : 'días cerrados'}` : undefined}
        />
        <WeekNav
          title={month.title}
          onPrev={() => month.setOffset((o) => o - 1)}
          onNext={() => month.setOffset((o) => o + 1)}
          onCalendar={() => month.setOffset(0)}
          unit="mes"
        />
        {error ? (
          <View style={styles.errorWrap}>
            <FormHint text={error} variant="error" />
          </View>
        ) : null}

        <SectionHeading title="Días cerrados" />
        <SummaryCard
          rows={[
            { label: 'Cobrado', value: money(c?.collected ?? 0) },
            { label: 'Comisiones', value: money(c?.commissions ?? 0) },
            { label: 'Salarios', value: money(c?.salaries ?? 0) },
          ]}
          total={{ label: 'Neto', value: money(c?.net ?? 0) }}
        />
        {c && c.skipped_days > 0 ? (
          <Text style={styles.note}>
            {c.skipped_days === 1 ? '1 día cerrado no entra' : `${c.skipped_days} días cerrados no entran`}: le
            falta una tasa de cambio o se cerró con otra moneda base.
          </Text>
        ) : null}
        {c && c.days > 0 ? (
          <View style={styles.block}>
            <StatRow
              label="Neto promedio por día"
              value={c.average_net === null ? '—' : money(c.average_net)}
              detail={
                change === null
                  ? undefined
                  : `${change >= 0 ? '+' : '−'}${percent(Math.abs(change))} frente a ${month.previousTitle}`
              }
            />
            <StatRow
              label="Mejor día"
              value={c.best_weekday ? (WEEKDAY_NAMES[c.best_weekday.weekday] ?? '—') : '—'}
              detail={c.best_weekday ? `Neto promedio ${money(c.best_weekday.average)}` : undefined}
            />
            <StatRow
              label="Peor día"
              value={c.worst_weekday ? (WEEKDAY_NAMES[c.worst_weekday.weekday] ?? '—') : '—'}
              detail={c.worst_weekday ? `Neto promedio ${money(c.worst_weekday.average)}` : undefined}
            />
            <StatRow
              label="Costo de personal"
              value={c.staff_cost_ratio === null ? '—' : percent(c.staff_cost_ratio)}
              detail="Salarios y comisiones sobre lo cobrado"
            />
          </View>
        ) : (
          <Text style={styles.empty}>Aún no hay días cerrados en este mes.</Text>
        )}

        {c && c.per_worker.length > 0 ? (
          <>
            <SectionHeading title="Por trabajador" />
            {c.per_worker.map((w) => (
              <StatRow
                key={w.worker_id}
                label={data?.workerNames[w.worker_id] ?? 'Trabajador eliminado'}
                value={money(w.average_income)}
                detail={
                  `${w.days_worked} ${w.days_worked === 1 ? 'día' : 'días'} · genera ${money(w.generated)} · cuesta ${money(w.income)}` +
                  (w.adjustments > 0
                    ? ` · ${w.adjustments} ${w.adjustments === 1 ? 'ajuste' : 'ajustes'} (${w.adjustment_total >= 0 ? '+' : ''}${money(w.adjustment_total)})`
                    : '')
                }
              />
            ))}
            <Text style={styles.note}>La cifra es su ingreso promedio por día trabajado.</Text>
          </>
        ) : null}

        <SectionHeading title="Clientes que más aportan" />
        {a && a.top_clients.length > 0 ? (
          a.top_clients.map((client) => (
            <StatRow
              key={client.id}
              label={data?.clients[client.id]?.name ?? 'Cliente eliminado'}
              value={money(client.total)}
              detail={`${client.count} ${client.count === 1 ? 'visita' : 'visitas'}`}
            />
          ))
        ) : (
          <Text style={styles.empty}>Sin turnos finalizados con cobro en este mes.</Text>
        )}

        <SectionHeading title="Clientes que no vuelven" />
        <FilterBar filters={INACTIVE_OPTIONS} selected={inactive} onSelect={setInactive} />
        {a && a.lapsed_clients.length > 0 ? (
          a.lapsed_clients.map((client) => {
            const info = data?.clients[client.id];
            return (
              <StatRow
                key={client.id}
                label={info?.name ?? 'Cliente'}
                detail={`Última visita hace ${client.days_since} días`}
                action={info?.phone ? <LinkText label="WhatsApp" onPress={() => openWhatsApp(info.phone ?? '')} /> : undefined}
              />
            );
          })
        ) : (
          <Text style={styles.empty}>Todos tus clientes volvieron en ese plazo o tienen turno agendado.</Text>
        )}

        <SectionHeading title="Servicios" />
        {a && a.top_services_by_count.length > 0 ? (
          <>
            <Text style={styles.subheading}>Más hechos</Text>
            {a.top_services_by_count.map((s) => (
              <StatRow key={s.id} label={data?.serviceNames[s.id] ?? 'Servicio'} value={`${s.count}`} />
            ))}
            <Text style={styles.subheading}>Que más ingresan</Text>
            {a.top_services_by_revenue.map((s) => (
              <StatRow key={s.id} label={data?.serviceNames[s.id] ?? 'Servicio'} value={money(s.total)} />
            ))}
          </>
        ) : (
          <Text style={styles.empty}>Sin turnos finalizados en este mes.</Text>
        )}

        {a && a.peak_hours.length > 0 ? (
          <>
            <SectionHeading title="Horas pico" />
            {a.peak_hours.map((h) => (
              <StatRow
                key={h.hour}
                label={`${String(h.hour).padStart(2, '0')}:00 a ${String(h.hour + 1).padStart(2, '0')}:00`}
                value={`${h.count} ${h.count === 1 ? 'turno' : 'turnos'}`}
              />
            ))}
          </>
        ) : null}

        {a && a.no_show_by_weekday.length > 0 ? (
          <>
            <SectionHeading title="Ausentes y cancelados" />
            {a.no_show_by_weekday.map((d) => (
              <StatRow
                key={d.weekday}
                label={WEEKDAY_NAMES[d.weekday] ?? ''}
                value={`${percent(d.no_show_rate)} · ${percent(d.cancelled_rate)}`}
                detail={`${d.total} ${d.total === 1 ? 'turno' : 'turnos'}`}
              />
            ))}
            <Text style={styles.note}>Primero el porcentaje de Ausentes y después el de Cancelados.</Text>
          </>
        ) : null}

        {a && a.unconverted_currencies.length > 0 ? (
          <Text style={styles.note}>
            Los cobros en {a.unconverted_currencies.join(', ')} no suman en clientes ni servicios: falta su
            tasa de cambio en Ajustes.
          </Text>
        ) : null}
      </ScrollView>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  block: { marginTop: t.spacing.sm },
  note: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  subheading: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.md,
    paddingBottom: t.spacing.xs,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textSecondary,
  },
  empty: {
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.md,
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
  },
  errorWrap: { paddingHorizontal: t.spacing.xl },
}));

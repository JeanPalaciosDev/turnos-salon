import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { averageNetChange } from '@turnos/core';

import { useAuth } from '../../src/auth/AuthProvider';
import { AppScreen } from '../../src/components';
import { MonthNav } from '../../src/components/agenda';
import { LinkText } from '../../src/components/atoms';
import { HomeHeader } from '../../src/components/detail';
import { FormHint } from '../../src/components/forms';
import { RankRow, StatSection, StatSectionHeader, StatTiles } from '../../src/components/stats';
import { FilterBar, StatRow, SummaryCard } from '../../src/components/lists';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import { WEEKDAY_NAMES } from '../../src/lib/clock';
import { openWhatsApp } from '../../src/lib/contactLinks';
import { formatMoney } from '../../src/lib/money';
import { useCurrencyChoice } from '../../src/lib/useCurrencyChoice';
import { useMonthPeriod } from '../../src/lib/useMonthPeriod';
import { loadStats, type StatsData, statsFor } from '../../src/stats/statsRepository';
import { createStyles } from '../../src/theme';

/** Opciones del umbral de "no vuelven", en días. */
const INACTIVE_OPTIONS = ['30 días', '45 días', '60 días', '90 días'];

const percent = (ratio: number) => `${Math.round(ratio * 100)} %`;

/**
 * Estadísticas del dueño (spec cierre-del-dia, fase 3, R9 y R10). Por mes. Con varias monedas,
 * los chips de arriba eligen el caso para toda la pantalla: "Total en CUP" convierte (los cierres
 * con las tasas congeladas de cada día; turnos y cobros con las de Ajustes) y "Solo USD" usa solo
 * lo movido en USD, sin convertir.
 */
export default function StatsScreen() {
  const { profile } = useAuth();
  const timeZone = useBusinessTimezone(profile);
  const styles = useStyles();
  const month = useMonthPeriod(timeZone);
  const [inactive, setInactive] = useState(INACTIVE_OPTIONS[1] ?? '45 días');
  const [data, setData] = useState<StatsData | null>(null);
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

  const base = data?.base_currency ?? '';
  const choice = useCurrencyChoice(data?.currencies ?? [], base);
  const view = useMemo(() => (data ? statsFor(data, choice.only ?? undefined) : null), [data, choice.only]);

  if (profile && profile.role !== 'owner') {
    return <Redirect href="/(app)/agenda" />;
  }

  const c = view?.closings;
  const currency = c?.currency ?? base;
  const money = (amount: number) => (currency ? formatMoney(amount, currency) : '—');
  const change = view ? averageNetChange(view.closings, view.previous) : null;
  const a = view?.appointments;
  // Con "Solo USD", un mes sin nada en USD en los días cerrados no muestra promedios en $0, y un
  // trabajador sin movimientos en USD no aparece.
  const moved = !c || !choice.only || c.collected !== 0 || c.commissions !== 0 || c.salaries !== 0;
  const workers = (c?.per_worker ?? []).filter((w) => !choice.only || w.income !== 0 || w.generated !== 0);

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <HomeHeader
          greeting="Estadísticas"
          subgreeting={c ? `${c.days} ${c.days === 1 ? 'día cerrado' : 'días cerrados'}` : undefined}
        />
        <MonthNav month={month} />
        {choice.several ? (
          <>
            <FilterBar filters={choice.filters} selected={choice.selected} onSelect={choice.onSelect} />
            <Text style={styles.note}>
              {choice.only
                ? `Solo lo que se cobró y pagó en ${choice.only}, sin convertir.`
                : `Convierte ${choice.othersText} a ${base}: los días cerrados con las tasas de cada día; clientes y servicios con las de Ajustes.`}
            </Text>
          </>
        ) : null}
        {error ? (
          <View style={styles.errorWrap}>
            <FormHint text={error} variant="error" />
          </View>
        ) : null}

        <SummaryCard
          header={<StatSectionHeader title="Días cerrados" icon="checkmark-done-outline" />}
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
        {c && c.days > 0 && moved ? (
          <StatTiles
            tiles={[
              {
                label: 'Neto promedio por día',
                value: c.average_net === null ? '—' : money(c.average_net),
                detail:
                  change === null
                    ? undefined
                    : `${change >= 0 ? '+' : '−'}${percent(Math.abs(change))} frente a ${month.previousTitle}`,
              },
              {
                label: 'Costo de personal',
                value: c.staff_cost_ratio === null ? '—' : percent(c.staff_cost_ratio),
                detail: 'Salarios y comisiones sobre lo cobrado',
              },
              {
                label: 'Mejor día',
                value: c.best_weekday ? (WEEKDAY_NAMES[c.best_weekday.weekday] ?? '—') : '—',
                detail: c.best_weekday ? `Neto promedio ${money(c.best_weekday.average)}` : undefined,
              },
              {
                label: 'Peor día',
                value: c.worst_weekday ? (WEEKDAY_NAMES[c.worst_weekday.weekday] ?? '—') : '—',
                detail: c.worst_weekday ? `Neto promedio ${money(c.worst_weekday.average)}` : undefined,
              },
            ]}
          />
        ) : (
          <Text style={styles.empty}>
            {c && c.days > 0
              ? `En los días cerrados de este mes no hubo cobros ni pagos en ${choice.only}.`
              : 'Aún no hay días cerrados en este mes.'}
          </Text>
        )}

        {workers.length > 0 ? (
          <StatSection
            title="Por trabajador"
            icon="people-outline"
            note="La cifra es su ingreso promedio por día trabajado."
          >
            {workers.map((w) => (
              <StatRow
                key={w.worker_id}
                inCard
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
          </StatSection>
        ) : null}

        <StatSection title="Clientes que más aportan" icon="star-outline">
          {a && a.top_clients.length > 0 ? (
            a.top_clients.map((client, i) => (
              <RankRow
                key={client.id}
                rank={i + 1}
                label={data?.clients[client.id]?.name ?? 'Cliente eliminado'}
                value={money(client.total)}
                detail={`${client.count} ${client.count === 1 ? 'visita' : 'visitas'}`}
                ratio={client.total / (a.top_clients[0]?.total || 1)}
              />
            ))
          ) : (
            <Text style={styles.emptyInCard}>Sin turnos finalizados con cobro en este mes.</Text>
          )}
        </StatSection>

        <StatSection title="Clientes que no vuelven" icon="hourglass-outline">
          <FilterBar filters={INACTIVE_OPTIONS} selected={inactive} onSelect={setInactive} flush />
          {a && a.lapsed_clients.length > 0 ? (
            a.lapsed_clients.map((client) => {
              const info = data?.clients[client.id];
              return (
                <StatRow
                  key={client.id}
                  inCard
                  label={info?.name ?? 'Cliente'}
                  detail={`Última visita hace ${client.days_since} días`}
                  action={info?.phone ? <LinkText label="WhatsApp" onPress={() => openWhatsApp(info.phone ?? '')} /> : undefined}
                />
              );
            })
          ) : (
            <Text style={styles.emptyInCard}>Todos tus clientes volvieron en ese plazo o tienen turno agendado.</Text>
          )}
        </StatSection>

        <StatSection title="Servicios" icon="cut-outline">
          {a && a.top_services_by_count.length > 0 ? (
            <>
              <Text style={styles.subheading}>Más hechos</Text>
              {a.top_services_by_count.map((s, i) => (
                <RankRow
                  key={s.id}
                  rank={i + 1}
                  label={data?.serviceNames[s.id] ?? 'Servicio'}
                  value={`${s.count}`}
                  ratio={s.count / (a.top_services_by_count[0]?.count || 1)}
                />
              ))}
              {a.top_services_by_revenue.length > 0 ? (
                <>
                  <Text style={styles.subheading}>Que más ingresan</Text>
                  {a.top_services_by_revenue.map((s, i) => (
                    <RankRow
                      key={s.id}
                      rank={i + 1}
                      label={data?.serviceNames[s.id] ?? 'Servicio'}
                      value={money(s.total)}
                      ratio={s.total / (a.top_services_by_revenue[0]?.total || 1)}
                    />
                  ))}
                </>
              ) : null}
            </>
          ) : (
            <Text style={styles.emptyInCard}>Sin turnos finalizados en este mes.</Text>
          )}
        </StatSection>

        {a && a.peak_hours.length > 0 ? (
          <StatSection title="Horas pico" icon="time-outline">
            {a.peak_hours.map((h, i) => (
              <RankRow
                key={h.hour}
                rank={i + 1}
                label={`${String(h.hour).padStart(2, '0')}:00 a ${String(h.hour + 1).padStart(2, '0')}:00`}
                value={`${h.count} ${h.count === 1 ? 'turno' : 'turnos'}`}
                ratio={h.count / (a.peak_hours[0]?.count || 1)}
              />
            ))}
          </StatSection>
        ) : null}

        {a && a.no_show_by_weekday.length > 0 ? (
          <StatSection
            title="Ausentes y cancelados"
            icon="close-circle-outline"
            note="Primero el porcentaje de Ausentes y después el de Cancelados."
          >
            {a.no_show_by_weekday.map((d) => (
              <StatRow
                key={d.weekday}
                inCard
                label={WEEKDAY_NAMES[d.weekday] ?? ''}
                value={`${percent(d.no_show_rate)} · ${percent(d.cancelled_rate)}`}
                detail={`${d.total} ${d.total === 1 ? 'turno' : 'turnos'}`}
              />
            ))}
          </StatSection>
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
  note: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  subheading: {
    paddingTop: t.spacing.sm,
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
  emptyInCard: {
    paddingVertical: t.spacing.sm,
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
  },
  errorWrap: { paddingHorizontal: t.spacing.xl },
}));

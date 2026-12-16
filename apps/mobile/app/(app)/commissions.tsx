import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';

import { useAuth } from '../../src/auth/AuthProvider';
import {
  type CommissionPeriodView,
  getCommissionsForPeriod,
} from '../../src/commissions/commissionRepository';
import { useBusinessTimezone, useCommissionsEnabled } from '../../src/lib/businessConfig';
import { endOfMonthIso, monthLabel, startOfMonthIso } from '../../src/lib/clock';
import { type AmountsDisplay, describeAmounts } from '../../src/lib/currencyDisplay';
import { AppScreen } from '../../src/components';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import { SummaryCard } from '../../src/components/lists';
import { createStyles } from '../../src/theme';

/**
 * Comisiones y dashboard del owner (tarea 15). Visible solo cuando el negocio
 * usa comisiones (commissions_enabled) y para la cuenta owner. El período por
 * defecto es el mes actual en la zona del negocio. Montos en moneda base.
 */
export default function CommissionsScreen() {
  const { profile } = useAuth();
  const timeZone = useBusinessTimezone(profile);
  const commissionsEnabled = useCommissionsEnabled(profile);
  const styles = useStyles();

  const [data, setData] = useState<CommissionPeriodView | null>(null);
  const [loading, setLoading] = useState(true);

  const startIso = useMemo(() => startOfMonthIso(timeZone), [timeZone]);
  const endIso = useMemo(() => endOfMonthIso(timeZone), [timeZone]);
  const period = useMemo(() => monthLabel(timeZone), [timeZone]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!profile || !commissionsEnabled) {
        setData(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      getCommissionsForPeriod(profile, startIso, endIso)
        .then((result) => {
          if (active) {
            setData(result);
            setLoading(false);
          }
        })
        .catch(() => {
          if (active) {
            setData(null);
            setLoading(false);
          }
        });
      return () => {
        active = false;
      };
    }, [profile, commissionsEnabled, startIso, endIso]),
  );

  if (profile && profile.role !== 'owner') {
    return <Redirect href="/(app)/agenda" />;
  }

  if (profile && !commissionsEnabled) {
    return <Redirect href="/(app)/owner" />;
  }

  const base = data?.base_currency ?? '';
  // F9: cada total se muestra en la moneda base (convertido con las tasas de Ajustes); si falta
  // una tasa, por moneda real con el aviso.
  const show = (amounts: Record<string, number> | undefined) =>
    describeAmounts(amounts ?? {}, data?.exchange_rates, base || null, '\n');
  const collected = show(data?.total_collected);
  const commissions = show(data?.total_commissions);
  const net = show(data?.net);
  const workers = (data?.per_worker ?? []).map((w) => ({ ...w, total: show(w.total_commission) }));
  const totals = [collected, commissions, net, ...workers.map((w) => w.total)];
  const conversionNote =
    totals.find((d) => d.note)?.note ??
    (totals.some((d) => d.baseTotalIsApprox)
      ? `Los montos en otras monedas se convierten a ${base} con las tasas de Ajustes: los totales son aproximados.`
      : null);
  const valueOf = (d: AmountsDisplay) => d.baseTotal ?? d.text;
  const finished = data?.completed_appointments ?? 0;
  const subtitle = `${period} · ${finished} ${finished === 1 ? 'turno finalizado' : 'turnos finalizados'}`;

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <HomeHeader greeting="Comisiones" subgreeting={subtitle} />

        <SummaryCard
          rows={[
            { label: 'Cobrado', value: valueOf(collected) },
            { label: 'Comisiones', value: valueOf(commissions) },
          ]}
          total={{ label: 'Neto', value: valueOf(net) }}
        />

        {conversionNote ? <Text style={styles.note}>{conversionNote}</Text> : null}

        <SectionHeading title="Por trabajador" />

        {loading ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Cargando comisiones...</Text>
          </View>
        ) : workers.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              No hay comisiones para este período. Aparecen cuando hay turnos
              finalizados con un profesional asignado.
            </Text>
          </View>
        ) : (
          workers.map((w) => (
            <View key={w.worker_id} style={styles.workerRow}>
              <View style={styles.workerInfo}>
                <Text style={styles.workerName}>{w.worker_name}</Text>
                <Text style={styles.workerMeta}>
                  {w.commission_type === 'percentage'
                    ? `${w.commission_value}% por defecto`
                    : 'Monto fijo por defecto'}
                  {w.overridden_service_count > 0
                    ? `  ·  ${w.overridden_service_count} ${
                        w.overridden_service_count === 1
                          ? 'servicio con excepción'
                          : 'servicios con excepción'
                      }`
                    : ''}
                  {'  ·  '}
                  {w.lines.length} {w.lines.length === 1 ? 'turno' : 'turnos'}
                </Text>
              </View>
              <View style={styles.workerAmounts}>
                <Text style={styles.workerAmount}>{valueOf(w.total)}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  empty: { padding: t.spacing.xxl, alignItems: 'center' },
  emptyText: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
    textAlign: 'center',
  },
  workerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSurface,
  },
  workerInfo: { flex: 1, gap: t.spacing.xs },
  workerName: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  workerMeta: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  workerAmounts: { alignItems: 'flex-end', gap: t.spacing.xs },
  note: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  workerAmount: {
    textAlign: 'right',
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
}));

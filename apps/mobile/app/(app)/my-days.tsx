import { ScrollView, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import {
  addAmounts,
  canViewOwnDayClosings,
  type CurrencyAmounts,
  workerIncomeStats,
} from '@turnos/core';

import { useAuth } from '../../src/auth/AuthProvider';
import { useBusinessCurrencies } from '../../src/business/businessSettingsRepository';
import { AppScreen } from '../../src/components';
import { WeekNav } from '../../src/components/agenda';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import { StatRow, SummaryCard, SyncNotice } from '../../src/components/lists';
import type { DayClosingLineModel } from '../../src/database';
import { observeMyDayClosingLines } from '../../src/dayClosings/myDaysRepository';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import { formatIsoDateLong, WEEKDAY_NAMES } from '../../src/lib/clock';
import { formatMoney } from '../../src/lib/money';
import { useMonthPeriod } from '../../src/lib/useMonthPeriod';
import { useObservable } from '../../src/lib/useObservable';
import { createStyles, tabularNums } from '../../src/theme';

/**
 * Montos por moneda real, sin convertir: el trabajador no recibe las tasas de cambio (R7.3).
 * Vacío muestra 0 en la moneda base.
 */
function amountsText(amounts: CurrencyAmounts, base: string): string {
  const entries = Object.entries(amounts);
  if (entries.length === 0) return base ? formatMoney(0, base) : '—';
  return entries.map(([currency, amount]) => formatMoney(amount, currency)).join(' + ');
}

/**
 * "Mis días" del trabajador (spec cierre-del-dia, fase 2, R7 y R8): los días cerrados del mes en
 * los que trabajó, con su comisión y salario, los totales y los promedios. Solo ve su propia
 * línea; lo cobrado del negocio y el neto no llegan a su teléfono.
 */
export default function MyDaysScreen() {
  const { profile } = useAuth();
  const timeZone = useBusinessTimezone(profile);
  const { baseCurrency } = useBusinessCurrencies(profile);
  const styles = useStyles();
  const { period, title, setOffset } = useMonthPeriod(timeZone);
  const canView = profile ? canViewOwnDayClosings(profile) : false;

  const startIso = period.start;
  const endIso = period.end;

  const lines = useObservable(
    () => (profile && canView ? observeMyDayClosingLines(profile, startIso, endIso) : undefined),
    [profile?.id, canView, startIso, endIso],
    [] as DayClosingLineModel[],
  );

  if (profile && !canView) {
    return <Redirect href={profile.role === 'owner' ? '/(app)/owner' : '/(app)/agenda'} />;
  }

  const worked = lines.filter((line) => line.worked);
  const stats = workerIncomeStats(
    worked.map((line) => ({
      closing_date: line.closingDate ?? '',
      worked: line.worked,
      commission_final: line.commissionFinal,
      commission_currency: line.commissionCurrency,
      salary: line.salary,
      salary_currency: line.salaryCurrency,
    })),
  );
  const text = (amounts: CurrencyAmounts) => amountsText(amounts, baseCurrency);
  const days = stats.days_worked;

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <SyncNotice />
        <HomeHeader
          greeting="Mis días"
          subgreeting={`${days} ${days === 1 ? 'día trabajado' : 'días trabajados'}`}
        />
        <WeekNav
          title={title}
          onPrev={() => setOffset((o) => o - 1)}
          onNext={() => setOffset((o) => o + 1)}
          onCalendar={() => setOffset(0)}
          unit="mes"
        />

        <SummaryCard
          rows={[
            { label: 'Comisiones', value: text(stats.total_commission) },
            { label: 'Salarios', value: text(stats.total_salary) },
          ]}
          total={{ label: 'Total del mes', value: text(stats.total_income) }}
        />

        {days > 0 ? (
          <>
            <SectionHeading title="Promedios" />
            <StatRow label="Por día trabajado" value={text(stats.average_income)} />
            <StatRow label="Comisión por día" value={text(stats.average_commission)} />
            <StatRow
              label="Tu mejor día"
              value={stats.best_weekday === null ? '—' : (WEEKDAY_NAMES[stats.best_weekday] ?? '—')}
            />
          </>
        ) : null}

        <SectionHeading title="Días cerrados" />
        {worked.length === 0 ? (
          <Text style={styles.empty}>
            Aún no hay días cerrados este mes. Aparecen cuando el salón cierra el día.
          </Text>
        ) : (
          worked.map((line) => (
            <View key={line.id} style={styles.dayRow}>
              <View style={styles.dayInfo}>
                <Text style={styles.dayDate}>{formatIsoDateLong(line.closingDate ?? '')}</Text>
                <Text style={styles.dayMeta}>
                  Comisión {formatMoney(line.commissionFinal, line.commissionCurrency)} · Salario{' '}
                  {formatMoney(line.salary, line.salaryCurrency)}
                </Text>
                {line.note ? <Text style={styles.dayMeta}>{line.note}</Text> : null}
              </View>
              <Text style={styles.dayTotal}>
                {text(
                  addAmounts(
                    { [line.commissionCurrency]: line.commissionFinal },
                    { [line.salaryCurrency]: line.salary },
                  ),
                )}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  empty: {
    padding: t.spacing.xl,
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
    textAlign: 'center',
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSurface,
  },
  dayInfo: { flex: 1, gap: t.spacing.xs },
  dayDate: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  dayMeta: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  dayTotal: {
    textAlign: 'right',
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.figure.fontFamily,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
}));

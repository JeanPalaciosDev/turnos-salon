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
import { MonthNav } from '../../src/components/agenda';
import { HomeHeader } from '../../src/components/detail';
import { SummaryCard, SyncNotice } from '../../src/components/lists';
import { StatSection, StatSectionHeader, StatTiles } from '../../src/components/stats';
import type { DayClosingLineModel } from '../../src/database';
import { observeMyDayClosingLines } from '../../src/dayClosings/myDaysRepository';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import { formatIsoDateLong, WEEKDAY_NAMES } from '../../src/lib/clock';
import { fitText } from '../../src/lib/fitText';
import { formatMoney } from '../../src/lib/money';
import { useMonthPeriod } from '../../src/lib/useMonthPeriod';
import { useObservable } from '../../src/lib/useObservable';
import { createStyles, tabularNums } from '../../src/theme';

/**
 * Montos por moneda real, sin convertir: el trabajador no recibe las tasas de cambio (R7.3).
 * Vacío muestra 0 en la moneda base.
 */
function amountsText(amounts: CurrencyAmounts, base: string, separator = ' + '): string {
  // La base primero y después las demás por orden alfabético, como en el resto de la app.
  const entries = Object.entries(amounts).sort(
    ([a], [b]) => Number(b === base) - Number(a === base) || a.localeCompare(b),
  );
  if (entries.length === 0) return base ? formatMoney(0, base) : '—';
  // Espacio que no se corta dentro de cada monto: si no cabe, pasa a otra línea en el "+".
  return entries
    .map(([currency, amount]) => formatMoney(amount, currency).replace(/ /g, '\u00A0'))
    .join(separator);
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
  const month = useMonthPeriod(timeZone);
  const { period } = month;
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
      commission_paid: line.commissionPaid,
      salary_paid: line.salaryPaid,
    })),
  );
  const text = (amounts: CurrencyAmounts) => amountsText(amounts, baseCurrency);
  /** En el mosaico, una moneda por renglón. */
  const perLine = (amounts: CurrencyAmounts) => amountsText(amounts, baseCurrency, '\n');
  const days = stats.days_worked;

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <SyncNotice />
        <HomeHeader
          greeting="Mis días"
          subgreeting={`${days} ${days === 1 ? 'día trabajado' : 'días trabajados'}`}
        />
        <MonthNav month={month} />

        <SummaryCard
          header={<StatSectionHeader title="Tu mes" icon="wallet-outline" />}
          rows={[
            { label: 'Comisiones', value: perLine(stats.total_commission) },
            { label: 'Salarios', value: perLine(stats.total_salary) },
          ]}
          total={{ label: 'Total del mes', value: perLine(stats.total_income) }}
        />

        {days > 0 ? (
          <StatTiles
            tiles={[
              {
                label: 'Promedio por día',
                value: perLine(stats.average_income),
              },
              {
                label: 'Comisión por día',
                value: perLine(stats.average_commission),
              },
              {
                label: 'Tu mejor día',
                value:
                  stats.best_weekday === null ? '—' : (WEEKDAY_NAMES[stats.best_weekday] ?? '—'),
              },
            ]}
          />
        ) : null}

        <StatSection title="Días cerrados" icon="checkmark-done-outline">
          {worked.length === 0 ? (
            <Text style={styles.empty}>
              Aún no hay días cerrados este mes. Aparecen cuando el salón cierra el día.
            </Text>
          ) : (
            worked.map((line) => {
              const total = perLine(addAmounts(line.commissionPaid, line.salaryPaid));
              return (
                <View key={line.id} style={styles.dayRow}>
                  <View style={styles.dayInfo}>
                    <Text style={styles.dayDate} {...fitText()}>
                      {formatIsoDateLong(line.closingDate ?? '')}
                    </Text>
                    {/* Un renglón por concepto. Son detalles: con varias monedas pasan a otra línea en
                        lugar de achicarse, para que todos los días tengan la misma letra. */}
                    <Text style={styles.dayMeta}>Comisión {text(line.commissionPaid)}</Text>
                    <Text style={styles.dayMeta}>Salario {text(line.salaryPaid)}</Text>
                    {line.note ? (
                      <Text style={[styles.dayMeta, styles.dayNote]}>{line.note}</Text>
                    ) : null}
                  </View>
                  {/* Una moneda por renglón, como "A pagar" en el cierre del dueño. */}
                  <Text style={styles.dayTotal} {...fitText(total)}>
                    {total}
                  </Text>
                </View>
              );
            })
          )}
        </StatSection>
      </ScrollView>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  empty: {
    paddingVertical: t.spacing.sm,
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
    borderTopWidth: 1,
    borderTopColor: t.palette.borderSubtle,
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
  dayNote: { fontStyle: 'italic', color: t.palette.textMuted },
  dayTotal: {
    maxWidth: '45%',
    textAlign: 'right',
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.figure.fontFamily,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
}));

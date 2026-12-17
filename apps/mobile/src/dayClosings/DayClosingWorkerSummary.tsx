import { Text, View } from 'react-native';
import { addAmounts, type ExchangeRates } from '@turnos/core';

import { createStyles, tabularNums } from '../theme';
import type { DayClosingLineView } from './dayClosingRepository';
import { amountsText, DayClosingWorkerHeading, paidText } from './DayClosingWorkerRow';

interface DayClosingWorkerSummaryProps {
  line: DayClosingLineView;
  baseCurrency: string;
  /** Tasas congeladas del día del cierre. */
  rates: ExchangeRates | null;
  commissionsEnabled: boolean;
}

/**
 * Un trabajador en el detalle de un día cerrado, solo lectura: lo que se le pagó (comisión y
 * salario) y lo que cobró. Solo se muestra a quien trabajó. Lo pagado va en sus monedas reales,
 * sin convertir: "A pagar" es lo que se le entrega de cada moneda, una por renglón.
 */
export function DayClosingWorkerSummary({
  line,
  baseCurrency,
  rates,
  commissionsEnabled,
}: DayClosingWorkerSummaryProps) {
  const styles = useStyles();
  const done = line.appointments_done;
  const total = addAmounts(commissionsEnabled ? line.commission_paid : {}, line.salary_paid);

  return (
    <View style={styles.row}>
      <View style={styles.info}>
        <DayClosingWorkerHeading
          name={line.worker_name}
          meta={
            done === 0
              ? 'Sin turnos finalizados'
              : `${done} ${done === 1 ? 'turno' : 'turnos'} · Cobró ${amountsText(line.collected, rates, baseCurrency)}`
          }
        />
        {/* Una línea por concepto: juntas no caben en pantallas angostas. */}
        {commissionsEnabled ? (
          <Text style={styles.meta}>Comisión {paidText(line.commission_paid, baseCurrency)}</Text>
        ) : null}
        <Text style={styles.meta}>Salario {paidText(line.salary_paid, baseCurrency)}</Text>
        {line.note ? <Text style={styles.note}>{line.note}</Text> : null}
      </View>
      <View style={styles.totalBox}>
        <Text style={styles.totalLabel}>A pagar</Text>
        <Text style={styles.total}>{paidText(total, baseCurrency, '\n')}</Text>
      </View>
    </View>
  );
}

const useStyles = createStyles((t) => ({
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
  info: { flex: 1, gap: t.spacing.xs },
  meta: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  note: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    fontStyle: 'italic',
    color: t.palette.textMuted,
  },
  totalBox: { alignItems: 'flex-end', maxWidth: '45%' },
  totalLabel: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textMuted,
  },
  total: {
    textAlign: 'right',
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.figure.fontFamily,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
}));

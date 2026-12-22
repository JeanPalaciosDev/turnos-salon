import { Text, View } from 'react-native';
import { addAmounts, type ExchangeRates } from '@turnos/core';

import { createStyles, tabularNums } from '../theme';
import type { DayClosingLineView } from './dayClosingRepository';
import { amountsText, DayClosingWorkerHeading, paidText } from './DayClosingWorkerRow';
import { AppText } from '../components/atoms';
import { ListRow } from '../components/lists';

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
    <ListRow>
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
          <AppText variant="small" tone="secondary">Comisión {paidText(line.commission_paid, baseCurrency)}</AppText>
        ) : null}
        <AppText variant="small" tone="secondary">Salario {paidText(line.salary_paid, baseCurrency)}</AppText>
        {line.note ? <Text style={styles.note}>{line.note}</Text> : null}
      </View>
      <View style={styles.totalBox}>
        <AppText variant="small" tone="muted">A pagar</AppText>
        <Text style={styles.total}>{paidText(total, baseCurrency, '\n')}</Text>
      </View>
    </ListRow>
  );
}

const useStyles = createStyles((t) => ({
  info: { flex: 1, gap: t.spacing.xs },
  note: {
    ...t.typeScale.small,
    fontStyle: 'italic',
    color: t.palette.textMuted,
  },
  totalBox: { alignItems: 'flex-end', maxWidth: '45%' },
  total: {
    textAlign: 'right',
    ...t.typeScale.h3,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
}));

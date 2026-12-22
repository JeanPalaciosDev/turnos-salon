import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { createStyles, tabularNums } from '../../theme';
import { fitText } from '../../lib/fitText';
import { Card } from '../atoms';

export type SummaryCardRow = { label: string; value: string };

interface SummaryCardProps {
  rows: SummaryCardRow[];
  /** Última fila, separada y destacada (p. ej., el Neto). */
  total: SummaryCardRow;
  /** Encabezado dentro de la tarjeta (p. ej., el título con ícono de Estadísticas). */
  header?: ReactNode;
}

/**
 * Resumen como cuenta (Cobrado − Comisiones = Neto) a todo el ancho, para que los montos largos y
 * el detalle por moneda quepan siempre. Lo usan Comisiones y el Cierre del día.
 */
export function SummaryCard({ rows, total, header }: SummaryCardProps) {
  const styles = useStyles();

  return (
    <Card style={styles.summary}>
      {header}
      {rows.map((row) => (
        <View key={row.label} style={styles.row}>
          <Text style={styles.label} {...fitText(row.label)}>
            {row.label}
          </Text>
          <Text style={styles.value} {...fitText(row.value)}>
            {row.value}
          </Text>
        </View>
      ))}
      <View style={[styles.row, styles.totalRow]}>
        <Text style={styles.totalLabel} {...fitText(total.label)}>
          {total.label}
        </Text>
        <Text style={styles.totalValue} {...fitText(total.value)}>
          {total.value}
        </Text>
      </View>
    </Card>
  );
}

const useStyles = createStyles((t) => ({
  summary: {
    marginHorizontal: t.spacing.xl,
    marginTop: t.spacing.sm,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: t.spacing.md,
    paddingVertical: t.spacing.sm,
  },
  // Las etiquetas son cortas y se leen enteras; la que cede espacio es la cifra.
  label: {
    flexShrink: 0,
    ...t.typeScale.body,
    color: t.palette.textSecondary,
  },
  value: {
    flexShrink: 1,
    textAlign: 'right',
    ...t.typeScale.h3,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
  totalRow: {
    marginTop: t.spacing.xs,
    paddingTop: t.spacing.md,
    borderTopWidth: 1,
    borderTopColor: t.palette.borderSubtle,
  },
  totalLabel: {
    flexShrink: 0,
    ...t.typeScale.h3,
    color: t.palette.textPrimary,
  },
  totalValue: {
    flexShrink: 1,
    textAlign: 'right',
    ...t.typeScale.figure,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
}));

import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { createStyles, tabularNums, themedShadow, useTheme } from '../../theme';
import { fitText } from '../../lib/fitText';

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
  const shadow = themedShadow(useTheme(), 'card');

  return (
    <View style={[styles.summary, shadow]}>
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
    </View>
  );
}

const useStyles = createStyles((t) => ({
  summary: {
    marginHorizontal: t.spacing.xl,
    marginTop: t.spacing.sm,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.sm,
    borderRadius: t.radius.card,
    backgroundColor: t.palette.bgSurface,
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
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textSecondary,
  },
  value: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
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
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  totalValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: t.typeScale.figure.fontSize,
    lineHeight: t.typeScale.figure.lineHeight,
    fontFamily: t.typeScale.figure.fontFamily,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
}));

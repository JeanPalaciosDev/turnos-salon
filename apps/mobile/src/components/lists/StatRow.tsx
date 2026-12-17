import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { createStyles, tabularNums } from '../../theme';
import { fitText } from '../../lib/fitText';

interface StatRowProps {
  label: string;
  /** Cifra a la derecha. */
  value?: string;
  /** Línea secundaria bajo la etiqueta. */
  detail?: string;
  /** En lugar de la cifra, una acción (p. ej., un enlace). */
  action?: ReactNode;
  /** Dentro de una tarjeta: sin margen lateral propio y con la línea arriba. */
  inCard?: boolean;
}

/** Fila de dato con etiqueta a la izquierda y cifra (o acción) a la derecha: "Mis días" y Estadísticas. */
export function StatRow({ label, value, detail, action, inCard = false }: StatRowProps) {
  const styles = useStyles();
  const text = useStatTextStyles();
  return (
    <View style={[styles.row, inCard && styles.rowInCard]}>
      <View style={styles.info}>
        <Text style={text.label} {...fitText(label)}>
          {label}
        </Text>
        {detail ? <Text style={text.detail}>{detail}</Text> : null}
      </View>
      {action ?? (value !== undefined ? <Text style={text.value} {...fitText(value)}>
            {value}
          </Text> : null)}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: t.spacing.md,
    paddingVertical: t.spacing.sm,
    paddingHorizontal: t.spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
  },
  rowInCard: {
    paddingHorizontal: 0,
    borderBottomWidth: 0,
    borderTopWidth: 1,
    borderTopColor: t.palette.borderSubtle,
  },
  info: { flex: 1, gap: t.spacing.xs },
}));

/** Textos de una fila de estadística (etiqueta, detalle y cifra): los comparten StatRow y RankRow. */
export const useStatTextStyles = createStyles((t) => ({
  label: { ...t.typeScale.body, color: t.palette.textPrimary },
  detail: { ...t.typeScale.small, color: t.palette.textSecondary },
  value: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.figure.fontFamily,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
}));

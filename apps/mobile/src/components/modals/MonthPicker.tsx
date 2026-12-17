import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { MONTH_NAMES } from './Calendar';
import { ConfirmCancelRow } from './ConfirmCancelRow';
import { PeriodStepper } from './PeriodStepper';

/** Un mes: año y mes de 0 (enero) a 11 (diciembre). */
export type YearMonth = { year: number; month: number };

interface MonthPickerProps {
  selected: YearMonth;
  /** El mes actual: se marca con un anillo y los posteriores quedan apagados (aún no hay datos). */
  current: YearMonth;
  onCancel: () => void;
  onConfirm: (value: YearMonth) => void;
}

const toIndex = ({ year, month }: YearMonth) => year * 12 + month;

/**
 * Selector de mes: el año arriba con sus flechas y los 12 meses en una grilla de 3 columnas.
 * Sigue el patrón del Calendar (elegir y luego Confirmar).
 */
export function MonthPicker({ selected, current, onCancel, onConfirm }: MonthPickerProps) {
  const styles = useStyles();
  const [year, setYear] = useState(selected.year);
  const [picked, setPicked] = useState(selected);

  return (
    <View style={styles.container}>
      <PeriodStepper
        label={String(year)}
        onPrev={() => setYear((y) => y - 1)}
        onNext={() => setYear((y) => y + 1)}
        prevLabel="Año anterior"
        nextLabel="Año siguiente"
        nextDisabled={year >= current.year}
      />
      <View style={styles.grid}>
        {MONTH_NAMES.map((name, month) => {
          const value = { year, month };
          const isSelected = toIndex(value) === toIndex(picked);
          const isCurrent = toIndex(value) === toIndex(current);
          const isFuture = toIndex(value) > toIndex(current);
          return (
            <View key={name} style={styles.cell}>
              <Pressable
                onPress={isFuture ? undefined : () => setPicked(value)}
                disabled={isFuture}
                style={({ pressed }) => [
                  styles.month,
                  !isSelected && isCurrent && styles.monthCurrent,
                  isSelected && styles.monthSelected,
                  pressed && !isSelected && styles.monthPressed,
                  isFuture && styles.monthFuture,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected, disabled: isFuture }}
                accessibilityLabel={`${name} ${year}${isCurrent ? ', este mes' : ''}`}
              >
                <Text style={[styles.monthText, isSelected && styles.monthTextSelected]}>
                  {name.slice(0, 3)}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      <ConfirmCancelRow onCancel={onCancel} onConfirm={() => onConfirm(picked)} style={styles.footer} />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: { gap: t.spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 3}%` as unknown as number, padding: t.spacing.xs },
  // 48px de alto: más que el mínimo táctil de 44.
  month: {
    height: 48,
    borderRadius: t.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCurrent: { borderWidth: 1, borderColor: t.palette.brandPrimary },
  monthSelected: { backgroundColor: t.palette.brandPrimary },
  monthPressed: { backgroundColor: t.palette.bgSunken },
  monthFuture: { opacity: 0.35 },
  monthText: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textPrimary,
  },
  monthTextSelected: { color: t.palette.btnPrimaryText },
  footer: { marginTop: t.spacing.md },
}));

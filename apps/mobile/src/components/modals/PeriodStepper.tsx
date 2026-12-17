import { Pressable, Text, View } from 'react-native';

import { createStyles } from '../../theme';

interface PeriodStepperProps {
  /** Lo que se muestra entre las flechas: "Diciembre 2026" o "2026". */
  label: string;
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
  /** Sin nada que ver más adelante (p. ej., años futuros), la flecha siguiente se apaga. */
  nextDisabled?: boolean;
}

/** Cabecera ‹ período › de los selectores de fecha (Calendar y MonthPicker). */
export function PeriodStepper({
  label,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
  nextDisabled = false,
}: PeriodStepperProps) {
  const styles = useStyles();
  return (
    <View style={styles.header}>
      <Pressable
        onPress={onPrev}
        style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
        accessibilityLabel={prevLabel}
        hitSlop={8}
      >
        <Text style={styles.navArrow}>‹</Text>
      </Pressable>
      <Text style={styles.title}>{label}</Text>
      <Pressable
        onPress={nextDisabled ? undefined : onNext}
        disabled={nextDisabled}
        style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed, nextDisabled && styles.disabled]}
        accessibilityLabel={nextLabel}
        accessibilityState={{ disabled: nextDisabled }}
        hitSlop={8}
      >
        <Text style={styles.navArrow}>›</Text>
      </Pressable>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: t.spacing.sm,
    marginBottom: t.spacing.xs,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: t.radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  disabled: { opacity: 0.3 },
  navArrow: {
    fontSize: t.typeScale.h2.fontSize,
    lineHeight: t.typeScale.h2.lineHeight,
    fontFamily: t.typeScale.h2.fontFamily,
    color: t.palette.textSecondary,
  },
  title: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
}));

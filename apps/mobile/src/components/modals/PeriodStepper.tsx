import { View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText, SquareButton } from '../atoms';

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
      <SquareButton
        variant="plain"
        size={36}
        onPress={onPrev}
        accessibilityLabel={prevLabel}
        hitSlop={8}
      >
        <AppText variant="h2" tone="secondary">‹</AppText>
      </SquareButton>
      <AppText variant="h3">{label}</AppText>
      <SquareButton
        variant="plain"
        size={36}
        onPress={onNext}
        disabled={nextDisabled}
        dimmed={nextDisabled}
        accessibilityLabel={nextLabel}
        hitSlop={8}
      >
        <AppText variant="h2" tone="secondary">›</AppText>
      </SquareButton>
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
}));

import { Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText, NavIcon, SquareButton } from '../atoms';

interface WeekNavProps {
  title: string;
  onPrev: () => void;
  onNext: () => void;
  onCalendar: () => void;
  /** Recarga desde el servidor. Sin esta prop no se muestra el botón. */
  onReload?: () => void;
  reloading?: boolean;
  /** Unidad que se recorre, para la accesibilidad de las flechas. Por defecto, la semana. */
  unit?: 'semana' | 'día' | 'mes';
}

export function WeekNav({
  title,
  onPrev,
  onNext,
  onCalendar,
  onReload,
  reloading = false,
  unit = 'semana',
}: WeekNavProps) {
  const unitLabel = { semana: 'Semana', día: 'Día', mes: 'Mes' }[unit];
  const styles = useStyles();

  return (
    <View style={styles.bar}>
      <SquareButton
        variant="plain"
        onPress={onPrev}
        accessibilityLabel={`${unitLabel} anterior`}
        hitSlop={8}
      >
        <AppText variant="h2" tone="secondary">‹</AppText>
      </SquareButton>

      <Text
        style={styles.title}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {title}
      </Text>

      <SquareButton
        variant="plain"
        onPress={onNext}
        accessibilityLabel={`${unitLabel} siguiente`}
        hitSlop={8}
      >
        <AppText variant="h2" tone="secondary">›</AppText>
      </SquareButton>

      {onReload ? (
        <SquareButton
          variant="plain"
          onPress={onReload}
          disabled={reloading}
          accessibilityLabel="Recargar desde el servidor"
          hitSlop={8}
        >
          <NavIcon name="reload" size={20} />
        </SquareButton>
      ) : null}

      <SquareButton
        variant="plain"
        onPress={onCalendar}
        accessibilityLabel="Ir a una fecha"
        hitSlop={8}
      >
        <NavIcon name="calendar-outline" size={20} />
      </SquareButton>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    paddingHorizontal: t.spacing.md,
    gap: t.spacing.xs,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    ...t.typeScale.h3,
    color: t.palette.textPrimary,
  },
}));

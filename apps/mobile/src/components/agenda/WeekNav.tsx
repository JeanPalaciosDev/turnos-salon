import { Pressable, Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { NavIcon } from '../atoms';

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
      <Pressable
        onPress={onPrev}
        style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
        accessibilityLabel={`${unitLabel} anterior`}
        hitSlop={8}
      >
        <Text style={styles.navArrow}>‹</Text>
      </Pressable>

      <Text
        style={styles.title}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {title}
      </Text>

      <Pressable
        onPress={onNext}
        style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
        accessibilityLabel={`${unitLabel} siguiente`}
        hitSlop={8}
      >
        <Text style={styles.navArrow}>›</Text>
      </Pressable>

      {onReload ? (
        <Pressable
          onPress={onReload}
          disabled={reloading}
          style={({ pressed }) => [styles.calendarBtn, pressed && styles.navBtnPressed]}
          accessibilityRole="button"
          accessibilityLabel="Recargar desde el servidor"
          hitSlop={8}
        >
          <NavIcon name="reload" size={20} />
        </Pressable>
      ) : null}

      <Pressable
        onPress={onCalendar}
        style={({ pressed }) => [styles.calendarBtn, pressed && styles.navBtnPressed]}
        accessibilityRole="button"
        accessibilityLabel="Ir a una fecha"
        hitSlop={8}
      >
        <NavIcon name="calendar-outline" size={20} />
      </Pressable>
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
  navBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: t.radius.control,
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: t.spacing.sm,
    paddingVertical: t.spacing.xs,
  },
  calendarBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: t.radius.control,
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: t.spacing.sm,
    paddingVertical: t.spacing.xs,
  },
  navBtnPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  navArrow: {
    fontSize: t.typeScale.h2.fontSize,
    lineHeight: t.typeScale.h2.lineHeight,
    fontFamily: t.typeScale.h2.fontFamily,
    color: t.palette.textSecondary,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  calendarIcon: {
    fontSize: 18,
  },
}));

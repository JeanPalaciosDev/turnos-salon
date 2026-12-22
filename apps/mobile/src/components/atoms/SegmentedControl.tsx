import { Pressable, Text, View } from 'react-native';

import { createStyles } from '../../theme';

interface SegmentedControlProps<T extends string> {
  options: readonly { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}

/** Elección entre pocas opciones en una sola barra (Claro/Oscuro, 12/24 horas). */
export function SegmentedControl<T extends string>({
  options,
  selected,
  onSelect,
}: SegmentedControlProps<T>) {
  const styles = useStyles();

  return (
    <View style={styles.bar} accessibilityRole="radiogroup">
      {options.map(({ value, label }) => {
        const active = value === selected;
        return (
          <Pressable
            key={value}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => onSelect(value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.text, active && styles.textActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  bar: {
    flexDirection: 'row',
    backgroundColor: t.palette.bgSunken,
    borderRadius: t.radius.control,
    padding: 3,
    gap: 3,
  },
  option: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  optionActive: {
    backgroundColor: t.palette.bgSurface,
    shadowColor: t.palette.shadowColor,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  text: {
    ...t.typeScale.body,
    color: t.palette.textSecondary,
  },
  textActive: { color: t.palette.textPrimary },
}));

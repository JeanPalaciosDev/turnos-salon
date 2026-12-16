import { type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { createStyles, useTheme } from '../../theme';

interface OptionRowProps {
  label: string;
  /** Segunda línea (subtítulo, precio · duración). */
  detail?: string;
  /** Alinea los números de `detail` en vertical (precios, duraciones). */
  tabularDetail?: boolean;
  selected: boolean;
  onPress: () => void;
  /** radio = selección única; checkbox = varias. */
  role: 'radio' | 'checkbox';
  /** Indicador de selección dibujado a la izquierda. */
  control: ReactNode;
  /** Entre el indicador y el texto (avatar). */
  leading?: ReactNode;
}

/** Estructura común de las filas de los selectores: indicador, avatar opcional y texto. */
export function OptionRow({
  label,
  detail,
  tabularDetail = false,
  selected,
  onPress,
  role,
  control,
  leading,
}: OptionRowProps) {
  const styles = useStyles();
  const { tabularNums } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected } : { checked: selected }}
    >
      {control}
      {leading}
      <View style={styles.textBlock}>
        <Text style={styles.label}>{label}</Text>
        {detail ? (
          <Text style={[styles.detail, tabularDetail && tabularNums]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
  },
  rowPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  textBlock: {
    flex: 1,
    gap: t.spacing.xs,
  },
  label: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textPrimary,
  },
  detail: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
}));

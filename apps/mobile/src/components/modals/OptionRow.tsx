import { type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { createStyles, useTheme } from '../../theme';
import { AppText } from '../atoms';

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
  /** Recién creado desde el selector: fondo tenue y etiqueta "Nuevo". */
  isNew?: boolean;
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
  isNew = false,
}: OptionRowProps) {
  const styles = useStyles();
  const { tabularNums } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, isNew && styles.rowNew, pressed && styles.rowPressed]}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected } : { checked: selected }}
    >
      {control}
      {leading}
      <View style={styles.textBlock}>
        <AppText>{label}</AppText>
        {detail ? (
          <Text style={[styles.detail, tabularDetail && tabularNums]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {isNew ? (
        <View style={styles.newTag}>
          <AppText variant="small">Nuevo</AppText>
        </View>
      ) : null}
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
  rowNew: {
    backgroundColor: t.palette.bgBase,
  },
  rowPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  textBlock: {
    flex: 1,
    gap: t.spacing.xs,
  },
  newTag: {
    backgroundColor: t.palette.brandSoft,
    borderRadius: t.radius.pill,
    paddingHorizontal: t.spacing.sm,
    paddingVertical: t.spacing.xs,
  },
  detail: {
    ...t.typeScale.small,
    color: t.palette.textSecondary,
  },
}));

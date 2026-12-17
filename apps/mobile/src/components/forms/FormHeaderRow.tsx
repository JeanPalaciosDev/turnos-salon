import { Pressable, Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { BackArrow, NavIcon } from '../atoms';
import { FORM_HEADER_HEIGHT } from './FormMenu';

interface FormHeaderRowProps {
  title: string;
  onBack?: () => void;
  /** Si viene, muestra el botón ⋯ a la derecha (abre el menú de acciones del formulario). */
  onMenu?: () => void;
}

export function FormHeaderRow({ title, onBack, onMenu }: FormHeaderRowProps) {
  const styles = useStyles();

  return (
    <View style={styles.row}>
      {onBack ? (
        <BackArrow onPress={onBack} />
      ) : (
        <View style={styles.spacer} />
      )}
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {/* Sin botón de inicio: en un formulario, ← es la única salida y no descarta datos sin aviso. */}
      {onMenu ? (
        <Pressable
          onPress={onMenu}
          style={({ pressed }) => [styles.spacer, styles.menuButton, pressed && styles.menuPressed]}
          accessibilityRole="button"
          accessibilityLabel="Más opciones"
        >
          <NavIcon name="ellipsis-vertical" size={22} />
        </Pressable>
      ) : (
        <View style={styles.spacer} />
      )}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: FORM_HEADER_HEIGHT,
    paddingHorizontal: t.spacing.xl,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: t.typeScale.h2.fontSize,
    lineHeight: t.typeScale.h2.lineHeight,
    fontFamily: t.typeScale.h2.fontFamily,
    color: t.palette.textPrimary,
  },
  spacer: {
    width: 44,
  },
  menuButton: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: t.radius.control,
  },
  menuPressed: {
    backgroundColor: t.palette.bgSunken,
  },
}));

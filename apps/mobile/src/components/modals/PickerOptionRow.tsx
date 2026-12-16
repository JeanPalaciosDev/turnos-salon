import { View } from 'react-native';

import { createStyles } from '../../theme';
import { Avatar } from '../atoms';
import { OptionRow } from './OptionRow';

interface PickerOptionRowProps {
  label: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  avatar?: { name: string; colorIndex?: number };
}

/**
 * Fila de opción con radio button para buscadores de clientes y trabajadores.
 * Cuando no hay avatar (caso "Sin asignar") muestra solo el label.
 */
export function PickerOptionRow({
  label,
  subtitle,
  selected,
  onPress,
  avatar,
}: PickerOptionRowProps) {
  const styles = useStyles();

  return (
    <OptionRow
      label={label}
      detail={subtitle}
      selected={selected}
      onPress={onPress}
      role="radio"
      control={
        <View style={[styles.radio, selected && styles.radioSelected]}>
          {selected && <View style={styles.radioInner} />}
        </View>
      }
      leading={
        avatar !== undefined ? (
          <Avatar name={avatar.name} size={32} colorIndex={avatar.colorIndex} />
        ) : undefined
      }
    />
  );
}

const useStyles = createStyles((t) => ({
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: t.palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: t.palette.brandPrimary,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: t.palette.brandPrimary,
  },
}));

import { View, type StyleProp, type ViewStyle } from 'react-native';

import { createStyles } from '../../theme';
import { Button } from '../atoms';

interface ConfirmCancelRowProps {
  onCancel: () => void;
  onConfirm: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Pie de los selectores de fecha y hora: "Cancelar" y "Confirmar" del mismo ancho. */
export function ConfirmCancelRow({ onCancel, onConfirm, style }: ConfirmCancelRowProps) {
  const styles = useStyles();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.button}>
        <Button variant="secondary" label="Cancelar" onPress={onCancel} />
      </View>
      <View style={styles.button}>
        <Button variant="primary" label="Confirmar" onPress={onConfirm} />
      </View>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    gap: t.spacing.sm,
    alignSelf: 'stretch',
  },
  button: {
    flex: 1,
  },
}));

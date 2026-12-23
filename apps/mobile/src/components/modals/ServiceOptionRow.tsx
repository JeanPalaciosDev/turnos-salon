import { Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { OptionRow } from './OptionRow';

interface ServiceOptionRowProps {
  label: string;
  price?: string;
  duration?: string;
  selected: boolean;
  onPress: () => void;
  isNew?: boolean;
}

/**
 * Fila de servicio con checkbox para el buscador multiselect de servicios.
 */
export function ServiceOptionRow({
  label,
  price,
  duration,
  selected,
  onPress,
  isNew,
}: ServiceOptionRowProps) {
  const styles = useStyles();
  const detail = [price, duration].filter(Boolean).join(' · ');

  return (
    <OptionRow
      label={label}
      detail={detail}
      tabularDetail
      selected={selected}
      onPress={onPress}
      role="checkbox"
      isNew={isNew}
      control={
        <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
          {selected && <Text style={styles.checkmark}>✓</Text>}
        </View>
      }
    />
  );
}

const useStyles = createStyles((t) => ({
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: t.spacing.xs,
    borderWidth: 2,
    borderColor: t.palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: {
    backgroundColor: t.palette.brandPrimary,
    borderColor: t.palette.brandPrimary,
  },
  checkmark: {
    fontSize: 12,
    lineHeight: 16,
    color: t.palette.btnPrimaryText,
    fontWeight: '700' as const,
  },
}));

import { View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText } from '../atoms';

interface FormLabelProps {
  label: string;
  required?: boolean;
  optional?: boolean;
}

export function FormLabel({ label, required = false, optional = false }: FormLabelProps) {
  const styles = useStyles();

  return (
    <View style={styles.row}>
      <AppText variant="small" tone="secondary">{label}</AppText>
      {required && <AppText variant="small" tone="danger"> *</AppText>}
      {optional && <AppText variant="small" tone="muted"> (opcional)</AppText>}
    </View>
  );
}

const useStyles = createStyles(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
}));

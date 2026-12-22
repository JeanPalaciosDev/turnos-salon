import { View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText, ToggleSwitch } from '../atoms';

interface ToggleRowProps {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}

export function ToggleRow({ label, value, onValueChange }: ToggleRowProps) {
  const styles = useStyles();

  return (
    <View style={styles.row}>
      <AppText>{label}</AppText>
      <ToggleSwitch value={value} onValueChange={onValueChange} />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: t.spacing.md,
  },
}));

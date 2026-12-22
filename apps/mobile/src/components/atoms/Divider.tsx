import { View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText } from './AppText';

interface DividerProps {
  label?: string;
  /** Separa grupos dentro de un menú o formulario: agrega un margen vertical chico. */
  spaced?: boolean;
}

export function Divider({ label, spaced = false }: DividerProps) {
  const styles = useStyles();

  if (!label) {
    return <View style={[styles.line, spaced && styles.spaced]} />;
  }

  return (
    <View style={[styles.row, spaced && styles.spaced]}>
      <View style={styles.lineFlex} />
      <AppText variant="small" tone="muted">{label}</AppText>
      <View style={styles.lineFlex} />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  line: {
    height: 1,
    backgroundColor: t.palette.borderSubtle,
  },
  spaced: { marginVertical: t.spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.sm,
  },
  lineFlex: {
    flex: 1,
    height: 1,
    backgroundColor: t.palette.borderSubtle,
  },
}));

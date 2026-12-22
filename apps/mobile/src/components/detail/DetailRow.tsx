import { type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText } from '../atoms';

interface DetailRowProps {
  label: string;
  value?: string;
  /** Renderiza el valor en textMuted en vez de textPrimary. */
  muted?: boolean;
  /** Contenido libre debajo del label (chips, tags, etc.). */
  children?: ReactNode;
}

export function DetailRow({ label, value, muted = false, children }: DetailRowProps) {
  const styles = useStyles();

  return (
    <View style={styles.row}>
      <AppText variant="small" tone="muted">{label}</AppText>
      {value !== undefined && (
        <Text style={[styles.value, muted && styles.valueMuted]}>{value}</Text>
      )}
      {children}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
    gap: t.spacing.xs,
  },
  value: {
    ...t.typeScale.body,
    color: t.palette.textPrimary,
  },
  valueMuted: {
    color: t.palette.textMuted,
  },
}));

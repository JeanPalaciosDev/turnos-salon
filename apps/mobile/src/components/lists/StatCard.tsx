import { Pressable, Text, View } from 'react-native';

import { fitText } from '../../lib/fitText';
import { createStyles, themedShadow, useTheme } from '../../theme';
import { AppText } from '../atoms';

interface StatCardProps {
  label: string;
  value: string | number;
  onPress?: () => void;
}

export function StatCard({ label, value, onPress }: StatCardProps) {
  const styles = useStyles();
  const theme = useTheme();
  const shadow = themedShadow(theme, 'card');

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, shadow, pressed && styles.cardPressed]}
      >
        <Text style={styles.value} {...fitText(String(value))}>{value}</Text>
        <AppText variant="small" tone="secondary">{label}</AppText>
      </Pressable>
    );
  }

  return (
    <View style={[styles.card, shadow]}>
      <Text style={styles.value} {...fitText(String(value))}>{value}</Text>
      <AppText variant="small" tone="secondary">{label}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  card: {
    backgroundColor: t.palette.bgSurface,
    borderRadius: t.radius.card,
    padding: t.spacing.lg,
    gap: t.spacing.xs,
  },
  cardPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  value: {
    ...t.typeScale.figure,
    ...t.tabularNums,
    color: t.palette.textPrimary,
  },
}));

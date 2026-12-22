import { View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText } from '../atoms';

interface HomeHeaderProps {
  greeting: string;
  subgreeting?: string;
}

export function HomeHeader({ greeting, subgreeting }: HomeHeaderProps) {
  const styles = useStyles();

  return (
    <View style={styles.container}>
      <AppText variant="display">{greeting}</AppText>
      {subgreeting !== undefined && (
        <AppText tone="secondary">{subgreeting}</AppText>
      )}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.lg,
    paddingBottom: t.spacing.sm,
    gap: t.spacing.xs,
  },
}));

import { View } from 'react-native';

import { createStyles, useTheme } from '../../theme';
import { AppText, NavIcon } from '../atoms';

export function WeekEmptyState() {
  const styles = useStyles();
  const { palette } = useTheme();

  return (
    <View style={styles.container}>
      <NavIcon name="calendar-outline" size={32} color={palette.textMuted} />
      <AppText tone="muted" align="center">No hay turnos agendados para este día</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: t.spacing.xl,
    gap: t.spacing.lg,
  },
}));

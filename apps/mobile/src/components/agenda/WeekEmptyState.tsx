import React from 'react';
import { Text, View } from 'react-native';

import { createStyles, useTheme } from '../../theme';
import { NavIcon } from '../atoms/NavIcon';

export function WeekEmptyState() {
  const styles = useStyles();
  const { palette } = useTheme();

  return (
    <View style={styles.container}>
      <NavIcon name="calendar-outline" size={32} color={palette.textMuted} />
      <Text style={styles.message}>No hay turnos agendados para este día</Text>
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
  message: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
    textAlign: 'center',
  },
}));

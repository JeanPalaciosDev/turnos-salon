import { Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText } from '../atoms';

interface BrandBlockProps {
  name?: string;
  tagline?: string;
}

export function BrandBlock({
  name = 'Turnos Salón',
  tagline = 'Tu agenda, simple y cálida',
}: BrandBlockProps) {
  const styles = useStyles();
  const initial = (name.charAt(0) || 'T').toUpperCase();

  return (
    <View style={styles.container}>
      <View style={styles.logoBox}>
        <Text style={styles.initial}>{initial}</Text>
      </View>
      <AppText variant="display">{name}</AppText>
      <AppText tone="secondary" align="center">{tagline}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    alignItems: 'center',
    gap: t.spacing.lg,
  },
  logoBox: {
    width: 80,
    height: 80,
    borderRadius: t.radius.modal,
    backgroundColor: t.palette.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontSize: 36,
    lineHeight: 44,
    fontFamily: 'Fraunces-SemiBold',
    color: t.palette.brandPrimary,
  },
}));

import { useRouter } from 'expo-router';
import { Text } from 'react-native';

import { createStyles } from '../../theme';
import { SquareButton } from './SquareButton';

interface BackArrowProps {
  onPress?: () => void;
}

export function BackArrow({ onPress }: BackArrowProps) {
  const router = useRouter();
  const styles = useStyles();

  return (
    <SquareButton onPress={onPress ?? (() => router.back())} accessibilityLabel="Volver">
      <Text style={styles.arrow}>←</Text>
    </SquareButton>
  );
}

const useStyles = createStyles((t) => ({
  arrow: {
    fontSize: 24,
    color: t.palette.textPrimary,
    lineHeight: 24,
  },
}));

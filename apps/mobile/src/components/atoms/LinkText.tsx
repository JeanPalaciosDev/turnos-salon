import { Pressable, Text } from 'react-native';

import { createStyles } from '../../theme';

interface LinkTextProps {
  label: string;
  onPress: () => void;
}

export function LinkText({ label, onPress }: LinkTextProps) {
  const styles = useStyles();

  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={12}>
      {({ pressed }) => (
        <Text style={[styles.text, pressed && styles.textPressed]}>{label}</Text>
      )}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  text: {
    ...t.typeScale.body,
    color: t.palette.brandPrimary,
    textDecorationLine: 'underline',
  },
  textPressed: {
    color: t.palette.brandPrimaryPressed,
  },
}));

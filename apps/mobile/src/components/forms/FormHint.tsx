import { Text } from 'react-native';

import { createStyles } from '../../theme';

interface FormHintProps {
  text: string;
  variant?: 'default' | 'error';
}

export function FormHint({ text, variant = 'default' }: FormHintProps) {
  const styles = useStyles();

  return (
    <Text style={[styles.hint, variant === 'error' && styles.hintError]}>{text}</Text>
  );
}

const useStyles = createStyles((t) => ({
  hint: {
    ...t.typeScale.micro,
    color: t.palette.textSecondary,
  },
  hintError: {
    color: t.palette.statusCancelledBorder,
  },
}));

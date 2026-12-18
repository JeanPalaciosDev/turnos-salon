import { TextInput } from 'react-native';

import { createStyles } from '../../theme';

interface CodeInputProps {
  value: string;
  onChange: (digits: string) => void;
  /** Máximo de dígitos; el borde se resalta al llegar a `fullLength`. */
  maxLength: number;
  fullLength?: number;
  accessibilityLabel: string;
}

/** Campo grande de código numérico (vinculación de trabajador, recuperación de contraseña). */
export function CodeInput({
  value,
  onChange,
  maxLength,
  fullLength = maxLength,
  accessibilityLabel,
}: CodeInputProps) {
  const styles = useStyles();

  return (
    <TextInput
      value={value}
      onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
      placeholder={'0'.repeat(fullLength)}
      keyboardType="number-pad"
      maxLength={maxLength}
      style={[styles.codeInput, value.length >= fullLength && styles.codeInputFull]}
      placeholderTextColor={styles.placeholder.color}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

const useStyles = createStyles((t) => ({
  codeInput: {
    backgroundColor: t.palette.bgSurface,
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    borderRadius: t.radius.control,
    height: 56,
    paddingHorizontal: t.spacing.xl,
    fontSize: 28,
    letterSpacing: 10,
    textAlign: 'center',
    color: t.palette.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  codeInputFull: {
    borderColor: t.palette.brandPrimary,
    borderWidth: 2,
  },
  placeholder: {
    color: t.palette.textMuted,
  },
}));

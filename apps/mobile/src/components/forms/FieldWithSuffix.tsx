import { useState } from 'react';
import { Pressable, TextInput, Text, View, type KeyboardTypeOptions } from 'react-native';

import { createStyles } from '../../theme';
import { Chevron } from '../atoms';

interface FieldWithSuffixProps {
  value: string;
  onChangeText: (text: string) => void;
  suffix: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  /** Hace tocable el sufijo (con ›), p. ej. para cambiar la moneda del monto. */
  onSuffixPress?: () => void;
  /** Etiqueta accesible del sufijo tocable. */
  suffixAccessibilityLabel?: string;
  /** Etiqueta accesible del campo, cuando no tiene un título propio al lado. */
  accessibilityLabel?: string;
}

export function FieldWithSuffix({
  value,
  onChangeText,
  suffix,
  placeholder,
  keyboardType = 'number-pad',
  onSuffixPress,
  suffixAccessibilityLabel,
  accessibilityLabel,
}: FieldWithSuffixProps) {
  const [focused, setFocused] = useState(false);
  const styles = useStyles();

  return (
    <View style={[styles.wrapper, focused && styles.wrapperFocused]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        keyboardType={keyboardType}
        accessibilityLabel={accessibilityLabel}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.input}
        placeholderTextColor={styles.placeholder.color}
      />
      {onSuffixPress ? (
        <Pressable
          onPress={onSuffixPress}
          style={({ pressed }) => [styles.suffixBox, styles.suffixPressable, pressed && styles.suffixPressed]}
          accessibilityRole="button"
          accessibilityLabel={suffixAccessibilityLabel}
          hitSlop={4}
        >
          <Text style={[styles.suffixText, styles.suffixTextPressable]}>{suffix}</Text>
          <Chevron small />
        </Pressable>
      ) : (
        <View style={styles.suffixBox}>
          <Text style={styles.suffixText}>{suffix}</Text>
        </View>
      )}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    borderRadius: t.radius.control,
    overflow: 'hidden',
  },
  wrapperFocused: {
    borderWidth: 2,
    borderColor: t.palette.accentWarm,
  },
  input: {
    flex: 1,
    // En web el campo no se achica solo y empujaría el sufijo fuera del borde.
    minWidth: 0,
    height: '100%',
    paddingHorizontal: t.spacing.md,
    ...t.typeScale.body,
    color: t.palette.textPrimary,
    backgroundColor: t.palette.bgSurface,
  },
  suffixBox: {
    height: '100%',
    justifyContent: 'center',
    backgroundColor: t.palette.bgSunken,
    borderLeftWidth: 1,
    borderLeftColor: t.palette.borderSubtle,
    paddingHorizontal: t.spacing.md,
  },
  suffixPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.xs,
    minWidth: 72,
  },
  suffixPressed: {
    backgroundColor: t.palette.borderSubtle,
  },
  suffixTextPressable: {
    color: t.palette.textPrimary,
  },
  suffixText: {
    ...t.typeScale.small,
    color: t.palette.textSecondary,
  },
  placeholder: {
    color: t.palette.textMuted,
  },
}));

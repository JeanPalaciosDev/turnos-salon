import React from 'react';
import { TextInput, View } from 'react-native';

import { createStyles } from '../../theme';
import { NavIcon } from '../atoms/NavIcon';

interface SearchInputBarProps {
  placeholder?: string;
  value?: string;
  onChangeText?: (text: string) => void;
}

export function SearchInputBar({
  placeholder = 'Buscar...',
  value,
  onChangeText,
}: SearchInputBarProps) {
  const styles = useStyles();

  return (
    <View style={styles.container}>
      <NavIcon name="search-outline" size={18} color={styles.icon.color as string} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={styles.placeholder.color as string}
        style={styles.input}
      />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    // Mismo margen horizontal que ListScreenHeader y FilterBar (spacing.xl).
    marginHorizontal: t.spacing.xl,
    marginBottom: t.spacing.md,
    backgroundColor: t.palette.bgSunken,
    borderRadius: t.radius.pill,
    paddingHorizontal: t.spacing.lg,
    gap: t.spacing.sm,
  },
  icon: {
    color: t.palette.textMuted,
  },
  input: {
    flex: 1,
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textPrimary,
  },
  placeholder: {
    color: t.palette.textMuted,
  },
}));

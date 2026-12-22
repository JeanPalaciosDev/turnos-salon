import { Text, type TextProps, type TextStyle } from 'react-native';

import { type Palette, type ResolvedTheme, useTheme } from '../../theme';

type TextTone = 'primary' | 'secondary' | 'muted' | 'brand' | 'danger';

const TONE_TOKEN = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  muted: 'textMuted',
  brand: 'brandPrimary',
  danger: 'statusCancelledBorder',
} as const satisfies Record<TextTone, keyof Palette>;

interface AppTextProps extends TextProps {
  /** Tamaño y fuente de la escala tipográfica (`typeScale`). */
  variant?: keyof ResolvedTheme['typeScale'];
  tone?: TextTone;
  align?: TextStyle['textAlign'];
}

/**
 * Texto de la app: escala tipográfica y color del tema sin escribir un estilo por texto. `style`
 * queda para lo propio de cada lugar (márgenes, flex). Usarlo en lugar de <Text> con un estilo que
 * solo repite fontSize, lineHeight, fontFamily y color.
 */
export function AppText({ variant = 'body', tone = 'primary', align, style, ...rest }: AppTextProps) {
  const { palette, typeScale } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        typeScale[variant],
        { color: palette[TONE_TOKEN[tone]] },
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}

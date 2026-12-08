import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { COLOR_FAMILIES, createStyles, useTheme } from '../theme';

/**
 * Selector de tema en línea para la pantalla de Ajustes: modos Claro/Oscuro y
 * la grilla de 7 colores, con ✓ en el activo. El cambio se aplica al instante
 * y es una preferencia del dispositivo.
 */
export function ThemePanel() {
  const { mode, color, setMode, setColor } = useTheme();
  const styles = useStyles();

  return (
    <View style={styles.container}>
      <View style={styles.modes} accessibilityRole="radiogroup">
        {(['light', 'dark'] as const).map((m) => {
          const active = mode === m;
          return (
            <Pressable
              key={m}
              style={[styles.mode, active && styles.modeActive]}
              onPress={() => setMode(m)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.modeText, active && styles.modeTextActive]}>
                {m === 'light' ? 'Claro' : 'Oscuro'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.swatches} accessibilityRole="radiogroup">
        {COLOR_FAMILIES.map((fam) => {
          const active = fam.key === color;
          return (
            <Pressable
              key={fam.key}
              style={[styles.swatch, { backgroundColor: fam.swatch }, active && styles.swatchActive]}
              onPress={() => setColor(fam.key)}
              accessibilityLabel={fam.label}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              {active && <Text style={styles.check}>✓</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: { gap: t.spacing.md },
  modes: {
    flexDirection: 'row',
    backgroundColor: t.palette.bgSunken,
    borderRadius: t.radius.control,
    padding: 3,
    gap: 3,
  },
  mode: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  modeActive: {
    backgroundColor: t.palette.bgSurface,
    shadowColor: t.palette.shadowColor,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  modeText: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textSecondary,
  },
  modeTextActive: { color: t.palette.textPrimary },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs },
  swatch: {
    // 40 px + gap sm: los 7 colores caben en una fila en pantallas de ~400 dp.
    width: 40,
    height: 40,
    borderRadius: t.radius.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchActive: {
    borderWidth: 3,
    borderColor: t.palette.textPrimary,
  },
  check: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
}));

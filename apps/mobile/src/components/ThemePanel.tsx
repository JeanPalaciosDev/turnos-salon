import { Pressable, Text, View } from 'react-native';

import { COLOR_FAMILIES, createStyles, useTheme } from '../theme';
import { SegmentedControl } from './atoms';

const MODES = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
] as const;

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
      <SegmentedControl options={MODES} selected={mode} onSelect={setMode} />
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

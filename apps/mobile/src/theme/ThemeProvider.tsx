import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { secureStore } from '../lib/secureStore';

import type { Palette, PaletteColor, PaletteMode } from './palettes.generated';
import { getPalette } from './palettes.tinted.generated';
import { elevation, personColors, radius, spacing, tabularNums, typeScale } from './tokens';

/** Familia de color por defecto y modo por defecto (§5.1). */
const DEFAULT_COLOR: PaletteColor = 'carmelita';
const DEFAULT_MODE: PaletteMode = 'light';

/** Clave del tema elegido en el almacenamiento del dispositivo. */
const THEME_STORAGE_KEY = 'turnos_theme';

/** Lee el tema guardado y descarta valores que no sean un modo o una familia válidos. */
function parseStoredTheme(raw: string): { mode?: PaletteMode; color?: PaletteColor } {
  try {
    const value = JSON.parse(raw) as { mode?: unknown; color?: unknown };
    const mode = value.mode === 'light' || value.mode === 'dark' ? value.mode : undefined;
    const color = COLOR_FAMILIES.some((f) => f.key === value.color)
      ? (value.color as PaletteColor)
      : undefined;
    return { mode, color };
  } catch {
    return {};
  }
}

/** Metadatos de cada familia para el ThemePanel (swatch = brand-primary en claro). */
export const COLOR_FAMILIES: { key: PaletteColor; label: string; swatch: string }[] = [
  { key: 'carmelita', label: 'Carmelita', swatch: '#8C6A56' },
  { key: 'morado', label: 'Morado', swatch: '#8B6FA8' },
  { key: 'azul', label: 'Azul', swatch: '#5F7FA6' },
  { key: 'rosa', label: 'Rosa', swatch: '#B5708C' },
  { key: 'verde', label: 'Verde', swatch: '#6E8F5C' },
  { key: 'amarillo', label: 'Amarillo', swatch: '#9C7830' },
  { key: 'naranja', label: 'Naranja', swatch: '#C1703C' },
];

/**
 * El tema resuelto que consumen los componentes: la paleta activa + los tokens
 * de forma (que no varían con el tema) + helpers derivados.
 */
export interface ResolvedTheme {
  mode: PaletteMode;
  color: PaletteColor;
  /** Colores de la paleta activa (carmelita-light, azul-dark, etc.). */
  palette: Palette;
  spacing: typeof spacing;
  radius: typeof radius;
  typeScale: typeof typeScale;
  elevation: typeof elevation;
  personColors: typeof personColors;
  tabularNums: typeof tabularNums;
}

interface ThemeContextValue extends ResolvedTheme {
  setMode: (mode: PaletteMode) => void;
  setColor: (color: PaletteColor) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function buildResolvedTheme(color: PaletteColor, mode: PaletteMode): ResolvedTheme {
  return {
    mode,
    color,
    palette: getPalette(color, mode),
    spacing,
    radius,
    typeScale,
    elevation,
    personColors,
    tabularNums,
  };
}

export function ThemeProvider({
  children,
  initialColor = DEFAULT_COLOR,
  initialMode = DEFAULT_MODE,
}: {
  children: React.ReactNode;
  initialColor?: PaletteColor;
  initialMode?: PaletteMode;
}) {
  const [mode, setModeState] = useState<PaletteMode>(initialMode);
  const [color, setColorState] = useState<PaletteColor>(initialColor);
  const userChanged = useRef(false);

  useEffect(() => {
    let active = true;
    void secureStore
      .getItem(THEME_STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw || userChanged.current) return;
        const saved = parseStoredTheme(raw);
        if (saved.mode) setModeState(saved.mode);
        if (saved.color) setColorState(saved.color);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!userChanged.current) return;
    void secureStore
      .setItem(THEME_STORAGE_KEY, JSON.stringify({ mode, color }))
      .catch(() => undefined);
  }, [mode, color]);

  const setMode = useCallback((next: PaletteMode) => {
    userChanged.current = true;
    setModeState(next);
  }, []);

  const setColor = useCallback((next: PaletteColor) => {
    userChanged.current = true;
    setColorState(next);
  }, []);

  const toggleMode = useCallback(() => {
    userChanged.current = true;
    setModeState((m) => (m === 'light' ? 'dark' : 'light'));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...buildResolvedTheme(color, mode),
      setMode,
      setColor,
      toggleMode,
    }),
    [color, mode, setMode, setColor, toggleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Hook principal: devuelve la paleta resuelta y los setters de tema. */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme debe usarse dentro de <ThemeProvider>');
  }
  return ctx;
}

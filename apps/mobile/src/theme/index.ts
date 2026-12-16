/**
 * Tema de la app — fuente de verdad de la identidad visual.
 * Ver .kiro/steering/design.md y el README de rediseño (§5).
 *
 * Sistema NUEVO (conmutable en caliente): usar SIEMPRE en código nuevo.
 *   - <ThemeProvider> en el root (app/_layout.tsx).
 *   - useTheme() para leer la paleta activa y cambiar mode/color.
 *   - createStyles((t) => ({...})) para todo estilo con color (§5.2).
 *
 * La capa de compat de abajo (`colors`/`spacing`/`typography`/`theme`) es
 * TEMPORAL: la consumen las pantallas viejas de app/ que se reemplazan en la
 * Fase 4. NO usarla en código nuevo. Se elimina cuando la última pantalla vieja
 * se haya reescrito.
 */

// --- Sistema nuevo (conmutable) ---
export {
  ThemeProvider,
  useTheme,
  COLOR_FAMILIES,
  type ResolvedTheme,
} from './ThemeProvider';
export { createStyles, themedShadow } from './createStyles';
export {
  PALETTE_COLORS,
  PALETTE_MODES,
  type Palette,
  type PaletteColor,
  type PaletteMode,
  type PaletteToken,
} from './palettes.generated';
export { getPalette, PALETTES } from './palettes.tinted.generated';
// `spacing` y `radius` se consumen vía useTheme().spacing / .radius.
export {
  fontFamily,
  typeScale,
  tabularNums,
  personColors,
  elevation,
} from './tokens';

export { fontFamilies } from './typography';

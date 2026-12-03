// @ts-nocheck
/**
 * Genera src/theme/palettes.tinted.generated.ts a partir de las paletas del diseño
 * (palettes.generated.ts). Es la paleta que usa la app en runtime.
 *
 *   node apps/mobile/scripts/tint-palettes.mjs
 *
 * Reglas, aplicadas a cada una de las 14 paletas:
 * - Neutros (fondos, superficies, bordes y textos) toman el tono (hue) del color de
 *   marca de la familia, conservando su luminosidad y reforzando la saturación, de
 *   modo que el color elegido tiñe toda la app. La tarjeta clara (bgSurface) sigue
 *   blanca para mantener la legibilidad de las fichas.
 * - Botón primario más marcado: se satura el color de marca y se ajusta su
 *   luminosidad hasta que su texto alcance 4,6:1 (WCAG AA con margen).
 * - Los colores de estado de cita y de persona NO cambian: son semánticos.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BASE = join(__dirname, '..', 'src', 'theme', 'palettes.generated.ts');
const OUT = join(__dirname, '..', 'src', 'theme', 'palettes.tinted.generated.ts');

const BUTTON_MIN_CONTRAST = 4.6;

/** Saturación objetivo por token y modo: [claro, oscuro]. */
const NEUTRAL_SATURATION = {
  bgBase: [0.55, 0.22],
  bgSurface: [null, 0.2],
  bgSunken: [0.45, 0.22],
  canvasBg: [0.35, 0.22],
  borderSubtle: [0.35, 0.16],
  borderStrong: [0.3, 0.16],
  textPrimary: [0.25, 0.4],
  textSecondary: [0.14, 0.28],
  textMuted: [0.14, 0.14],
  brandSoft: [0.5, 0.28],
};

/** Textos que deben conservar al menos el contraste original sobre la tarjeta. */
const TEXT_TOKENS = ['textPrimary', 'textSecondary', 'textMuted'];

/** Ajuste de luminosidad por token y modo (en puntos de L), para que el tinte se note. */
const NEUTRAL_LIGHTNESS_SHIFT = {
  bgBase: [-0.015, 0],
  bgSunken: [-0.01, 0],
};

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]) {
  if (s === 0) return [l, l, l];
  const hue = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)];
}

const toHsl = (hex) => rgbToHsl(hexToRgb(hex));
const fromHsl = (hsl) => rgbToHex(hslToRgb(hsl));

function luminance(hex) {
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const [r, g, b] = hexToRgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mueve la luminosidad del color de marca hasta que su texto alcance el mínimo. */
function fitButton(hsl, textHex, direction) {
  let [h, s, l] = hsl;
  for (let i = 0; i < 100 && contrast(fromHsl([h, s, l]), textHex) < BUTTON_MIN_CONTRAST; i++) {
    l = Math.min(1, Math.max(0, l + direction * 0.005));
  }
  return [h, s, l];
}

function tintPalette(base, modeIndex) {
  const out = { ...base };
  const [brandHue, brandSat] = toHsl(base.brandPrimary);

  for (const [token, sats] of Object.entries(NEUTRAL_SATURATION)) {
    const targetSat = sats[modeIndex];
    if (targetSat == null) continue;
    const [, , l] = toHsl(base[token]);
    const shift = NEUTRAL_LIGHTNESS_SHIFT[token]?.[modeIndex] ?? 0;
    out[token] = fromHsl([brandHue, targetSat, Math.min(1, Math.max(0, l + shift))]);
  }

  const isDark = modeIndex === 1;

  for (const token of TEXT_TOKENS) {
    const target = contrast(base[token], base.bgSurface);
    let [h, s, l] = toHsl(out[token]);
    for (let i = 0; i < 100 && contrast(fromHsl([h, s, l]), out.bgSurface) < target; i++) {
      l = Math.min(1, Math.max(0, l + (isDark ? 0.005 : -0.005)));
    }
    out[token] = fromHsl([h, s, l]);
  }

  if (isDark) out.btnPrimaryText = out.bgBase;

  const strongerSat = Math.min(1, brandSat * 1.15 + 0.05);
  const [, , brandL] = toHsl(base.brandPrimary);
  const button = fitButton([brandHue, strongerSat, brandL], out.btnPrimaryText, isDark ? 1 : -1);
  out.brandPrimary = fromHsl(button);
  out.brandPrimaryPressed = fromHsl([
    button[0],
    button[1],
    Math.min(1, Math.max(0, button[2] + (isDark ? 0.07 : -0.08))),
  ]);

  if (!isDark) {
    const [r, g, b] = hexToRgb(out.textPrimary).map((v) => Math.round(v * 255));
    out.overlayModal = `rgba(${r},${g},${b},0.4)`;
    out.shadowColor = out.textPrimary;
  }

  return out;
}

const src = readFileSync(BASE, 'utf8');
const objStart = src.indexOf('= {', src.indexOf('export const PALETTES'));
const basePalettes = JSON.parse(
  src.slice(src.indexOf('{', objStart), src.lastIndexOf('} as const;') + 1),
);

const tinted = {};
for (const [name, palette] of Object.entries(basePalettes)) {
  tinted[name] = tintPalette(palette, name.endsWith('-dark') ? 1 : 0);
}

const body = `// AUTO-GENERADO por apps/mobile/scripts/tint-palettes.mjs — NO editar a mano.
// Deriva de palettes.generated.ts: los neutros toman el tono de cada familia de color
// y el botón primario se refuerza. Re-correr el script si cambia la paleta base.
/* eslint-disable */
import type { Palette, PaletteColor, PaletteMode } from './palettes.generated';

export const PALETTES: Record<\`\${PaletteColor}-\${PaletteMode}\`, Palette> = ${JSON.stringify(
  tinted,
  null,
  2,
)} as const;

export function getPalette(color: PaletteColor, mode: PaletteMode): Palette {
  return PALETTES[\`\${color}-\${mode}\`];
}
`;

writeFileSync(OUT, body, 'utf8');
console.log(`OK: ${OUT} (${Object.keys(tinted).length} paletas teñidas)`);

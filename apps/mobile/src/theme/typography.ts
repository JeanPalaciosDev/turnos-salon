/**
 * Nombres de familia registrados vía expo-font en el layout raíz (ver `app/_layout.tsx`).
 * Cada peso es una familia propia porque RN no aplica de forma fiable el eje `fontWeight` sobre
 * una sola familia estática. Las claves deben coincidir exactamente con las de `useFonts(...)`.
 * La escala tipográfica vive en `tokens.ts` (`typeScale`) y se consume con `useTheme()`.
 */
export const fontFamilies = {
  /** Fraunces SemiBold — display y h2 (títulos y nombres). Las cifras usan Public Sans. */
  displaySemiBold: 'Fraunces-SemiBold',
  /** Fraunces Regular — cuerpo serif ocasional. */
  displayRegular: 'Fraunces-Regular',
  /** Public Sans Regular (400) — cuerpo. */
  bodyRegular: 'PublicSans-Regular',
  /** Public Sans Medium (500) — small. */
  bodyMedium: 'PublicSans-Medium',
  /** Public Sans SemiBold (600) — labels, botones. */
  bodySemiBold: 'PublicSans-SemiBold',
} as const;

/**
 * Props de <Text> para que un título, nombre, fecha o cifra quepa en su ancho achicando la letra
 * (hasta el 75 %) en lugar de partirse en dos renglones. Si el texto trae "\n" (una moneda por
 * renglón), respeta esos renglones. No usarlo en notas ni detalles largos: achicados no se leen.
 */
export function fitText(text: string | undefined = '') {
  return {
    numberOfLines: Math.max(1, text.split('\n').length),
    adjustsFontSizeToFit: true,
    minimumFontScale: 0.75,
  } as const;
}

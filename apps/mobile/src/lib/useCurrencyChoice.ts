import { useState } from 'react';

/**
 * Chips "Total en CUP" / "Solo USD" (uno por moneda): dos casos separados, convertir todo a la
 * base o ver solo lo que se movió en una moneda. `currencies` trae la base primero. Con una sola
 * moneda no hay chips (`several` false). Si la moneda elegida deja de aparecer (otro día u otro
 * mes), vuelve al total.
 */
export function useCurrencyChoice(currencies: string[], baseCurrency: string) {
  const base = baseCurrency.trim().toUpperCase();
  const totalChip = `Total en ${base}`;
  const chipOf = (currency: string) => `Solo ${currency}`;
  const [selected, setSelected] = useState(totalChip);

  const several = currencies.length > 1;
  const others = currencies.filter((c) => c !== base);
  const only = several ? (currencies.find((c) => chipOf(c) === selected) ?? null) : null;
  return {
    several,
    /** La moneda del chip "Solo …" elegido, o null con el total. */
    only,
    filters: [totalChip, ...currencies.map(chipOf)],
    selected: only ? selected : totalChip,
    onSelect: setSelected,
    /** Las monedas que el total convierte a la base, para la nota: "EUR y USD". */
    othersText:
      others.length > 1 ? `${others.slice(0, -1).join(', ')} y ${others[others.length - 1]}` : (others[0] ?? ''),
  };
}

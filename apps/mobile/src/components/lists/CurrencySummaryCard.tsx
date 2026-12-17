import { Text } from 'react-native';
import { currenciesOf, type CurrencyAmounts, type ExchangeRates } from '@turnos/core';

import { describeAmounts } from '../../lib/currencyDisplay';
import { formatMoney } from '../../lib/money';
import { useCurrencyChoice } from '../../lib/useCurrencyChoice';
import { createStyles } from '../../theme';
import { FilterBar } from './FilterBar';
import { SummaryCard } from './SummaryCard';

export type CurrencySummaryRow = { label: string; amounts: CurrencyAmounts };

interface CurrencySummaryCardProps {
  rows: CurrencySummaryRow[];
  /** Última fila, separada y destacada (p. ej., el Neto). */
  total: CurrencySummaryRow;
  baseCurrency: string;
  rates: ExchangeRates | null;
  /** De dónde salen las tasas, para la nota: "del día del cierre", "de Ajustes". */
  ratesSource: string;
}

/**
 * Resumen (Cobrado − … = Neto) con dos casos separados, elegidos con chips cuando hay más de
 * una moneda: "Total en CUP" convierte todo a la moneda base con las tasas, y "Solo USD" (uno
 * por moneda) muestra lo que se movió en esa moneda, sin convertir. Con una sola moneda no hay
 * chips.
 */
export function CurrencySummaryCard({
  rows,
  total,
  baseCurrency,
  rates,
  ratesSource,
}: CurrencySummaryCardProps) {
  const styles = useStyles();
  const base = baseCurrency.trim().toUpperCase();
  const choice = useCurrencyChoice(
    currenciesOf([...rows, total].map((row) => row.amounts), base),
    base
  );
  const currency = choice.only;

  const value = (amounts: CurrencyAmounts) => {
    if (currency) return formatMoney(amounts[currency] ?? 0, currency);
    const display = describeAmounts(amounts, rates, base || null);
    return display.baseTotal ?? '—';
  };
  const missingRates = [...rows, total]
    .map((row) => describeAmounts(row.amounts, rates, base || null).note)
    .find(Boolean);
  const note = !choice.several
    ? null
    : currency
      ? `Solo lo que se cobró y pagó en ${currency}, sin convertir.`
      : (missingRates ?? `Convierte ${choice.othersText} a ${base} con las tasas ${ratesSource}.`);

  return (
    <>
      {choice.several ? (
        <FilterBar filters={choice.filters} selected={choice.selected} onSelect={choice.onSelect} />
      ) : null}
      <SummaryCard
        rows={rows.map((row) => ({ label: row.label, value: value(row.amounts) }))}
        total={{ label: total.label, value: value(total.amounts) }}
      />
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </>
  );
}

const useStyles = createStyles((t) => ({
  note: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
}));

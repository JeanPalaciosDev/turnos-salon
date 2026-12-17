import { Pressable, Text, View } from 'react-native';
import type { CurrencyAmounts } from '@turnos/core';

import { formatMoneyInput, parseMoneyInput } from '../lib/money';
import { createStyles } from '../theme';
import { IconButton } from './atoms';
import { MoneyField } from './MoneyField';

/** Un monto mientras se escribe: el texto tal cual y su moneda. */
export type MoneyEntry = { currency: string; value: string };

/**
 * Montos por moneda como filas editables, la base primero. Sin montos queda una fila en
 * `fallbackCurrency` con 0, para que siempre haya dónde escribir.
 */
export function entriesFromAmounts(amounts: CurrencyAmounts, fallbackCurrency: string): MoneyEntry[] {
  const entries = Object.entries(amounts)
    .filter(([, amount]) => amount !== 0)
    .sort(([a], [b]) => (a === fallbackCurrency ? -1 : b === fallbackCurrency ? 1 : a.localeCompare(b)))
    .map(([currency, amount]) => ({ currency, value: formatMoneyInput(amount) }));
  return entries.length > 0 ? entries : [{ currency: fallbackCurrency, value: formatMoneyInput(0) }];
}

/**
 * Filas → montos por moneda. Una fila vacía no cuenta; un monto ilegible llega como NaN y la
 * validación del dominio lo rechaza con su mensaje.
 */
export function amountsFromEntries(entries: MoneyEntry[]): CurrencyAmounts {
  const amounts: CurrencyAmounts = {};
  for (const entry of entries) {
    if (!entry.value.trim()) continue;
    amounts[entry.currency] = (amounts[entry.currency] ?? 0) + parseMoneyInput(entry.value);
  }
  return amounts;
}

interface MoneyAmountsFieldProps {
  entries: MoneyEntry[];
  onChange: (entries: MoneyEntry[]) => void;
  /** Monedas aceptadas por el negocio (la base primero). */
  accepted: string[];
  /** Título del selector de moneda. */
  title: string;
}

/**
 * Un monto que se puede pagar en varias monedas (spec cierre-del-dia, fase 4): una fila por
 * moneda, "+ Agregar moneda" suma la siguiente aceptada que falta y ✕ quita una fila. Cada fila
 * solo ofrece las monedas que no usan las otras, así no se repiten.
 */
export function MoneyAmountsField({ entries, onChange, accepted, title }: MoneyAmountsFieldProps) {
  const styles = useStyles();
  const used = new Set(entries.map((entry) => entry.currency));
  const missing = accepted.filter((currency) => !used.has(currency));

  const patch = (index: number, change: Partial<MoneyEntry>) =>
    onChange(entries.map((entry, i) => (i === index ? { ...entry, ...change } : entry)));

  return (
    <View style={styles.wrap}>
      {entries.map((entry, index) => (
        <View key={entry.currency} style={styles.row}>
          <View style={styles.field}>
            <MoneyField
              value={entry.value}
              onChangeText={(value) => patch(index, { value })}
              currency={entry.currency}
              onCurrencyChange={(currency) => patch(index, { currency })}
              accepted={accepted.filter((c) => c === entry.currency || !used.has(c))}
              title={title}
            />
          </View>
          {entries.length > 1 ? (
            <IconButton
              icon="✕"
              variant="danger"
              accessibilityLabel={`Quitar ${entry.currency}`}
              onPress={() => onChange(entries.filter((_, i) => i !== index))}
            />
          ) : null}
        </View>
      ))}
      {missing.length > 0 ? (
        <Pressable
          onPress={() => onChange([...entries, { currency: missing[0] ?? '', value: '' }])}
          accessibilityRole="button"
          style={styles.add}
        >
          {({ pressed }) => (
            <Text style={[styles.addText, pressed && styles.addTextPressed]}>+ Agregar moneda</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  wrap: { gap: t.spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm },
  field: { flex: 1 },
  // 44px de alto: el área táctil mínima.
  add: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  addText: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.brandPrimary,
  },
  addTextPressed: { color: t.palette.brandPrimaryPressed },
}));

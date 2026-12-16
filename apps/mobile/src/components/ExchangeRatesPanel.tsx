import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { UserProfile } from '@turnos/core';

import {
  BusinessSettingsValidationError,
  updateExchangeRates,
  type BusinessSettings,
} from '../business/businessSettingsRepository';
import { formatRate, parseRateInput } from '../lib/rates';
import { createStyles, fontFamilies } from '../theme';
import { Button, IconButton } from './atoms';
import { FieldWithSuffix, FormHint } from './forms';
import { SelectModal } from './modals';
import { CURRENCY_OPTIONS } from './modals/currencyOptions';

type RateRow = { currency: string; value: string };

function rowsFrom(settings: BusinessSettings | null): RateRow[] {
  if (!settings?.exchangeRates) return [];
  const saved = settings.exchangeRates;
  if (saved.base !== settings.baseCurrency) return [];
  return Object.entries(saved.rates)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, micro]) => ({ currency, value: formatRate(micro) }));
}

/**
 * Tasas de cambio del negocio (F9). Solo sirven para MOSTRAR un total aproximado en la moneda
 * base: los cobros se guardan siempre en la moneda en que se hicieron. Se guardan por RPC y
 * requieren conexión, como el resto de los ajustes del negocio.
 */
export function ExchangeRatesPanel({
  profile,
  settings,
  onSaved,
}: {
  profile: UserProfile;
  settings: BusinessSettings | null;
  onSaved: () => void;
}) {
  const styles = useStyles();
  const base = settings?.baseCurrency ?? '';
  const [rows, setRows] = useState<RateRow[]>(() => rowsFrom(settings));
  const [dirty, setDirty] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!dirty) setRows(rowsFrom(settings));
  }, [settings, dirty]);

  const stale = Boolean(
    settings?.exchangeRates &&
      settings.exchangeRates.base !== settings.baseCurrency &&
      Object.keys(settings.exchangeRates.rates).length > 0
  );

  const change = (next: RateRow[]) => {
    setRows(next);
    setDirty(true);
    setSaved(false);
    setErrors([]);
  };

  const onSave = async () => {
    if (!settings || busy) return;
    const rates: Record<string, number> = {};
    const invalid: string[] = [];
    for (const row of rows) {
      const micro = parseRateInput(row.value);
      if (Number.isNaN(micro)) invalid.push(`La tasa de ${row.currency} debe ser un número mayor a 0`);
      else rates[row.currency] = micro;
    }
    if (invalid.length > 0) {
      setErrors(invalid);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      await updateExchangeRates(profile, base, rates);
      setDirty(false);
      setSaved(true);
      onSaved();
    } catch (e) {
      if (e instanceof BusinessSettingsValidationError) setErrors(e.messages);
      else setErrors([e instanceof Error ? e.message : 'No se pudieron guardar las tasas.']);
    } finally {
      setBusy(false);
    }
  };

  const used = new Set([base, ...rows.map((r) => r.currency)]);
  const options = CURRENCY_OPTIONS.filter((o) => !used.has(o.value));

  return (
    <View style={styles.wrap}>
      <Text style={styles.hint}>
        Los cobros se guardan en la moneda en que se hicieron. Estas tasas solo sirven para
        mostrar totales aproximados en {base || 'la moneda base'}.
      </Text>

      {stale ? (
        <FormHint
          text={`Las tasas guardadas eran para ${settings?.exchangeRates?.base}. Cárgalas de nuevo para ${base}.`}
          variant="error"
        />
      ) : null}

      {rows.map((row, index) => (
        <View key={row.currency} style={styles.row}>
          <Text style={styles.currency}>1 {row.currency} =</Text>
          <View style={styles.field}>
            <FieldWithSuffix
              value={row.value}
              onChangeText={(value) =>
                change(rows.map((r, i) => (i === index ? { ...r, value } : r)))
              }
              suffix={base}
              placeholder="0"
              keyboardType="decimal-pad"
            />
          </View>
          <IconButton
            icon="✕"
            variant="danger"
            onPress={() => change(rows.filter((_, i) => i !== index))}
          />
        </View>
      ))}

      {rows.length === 0 && !stale ? (
        <Text style={styles.hint}>Todavía no hay tasas cargadas.</Text>
      ) : null}

      {errors.map((msg) => (
        <FormHint key={msg} text={msg} variant="error" />
      ))}
      {saved ? <FormHint text="Tasas guardadas." /> : null}

      <Button
        variant="secondary"
        label="Agregar moneda"
        onPress={() => setPickerOpen(true)}
        disabled={!settings || busy}
      />
      <Button
        variant="primary"
        label={busy ? 'Guardando…' : 'Guardar tasas'}
        onPress={() => void onSave()}
        disabled={!settings || busy || !dirty}
      />

      <SelectModal
        visible={pickerOpen}
        title="Moneda"
        options={options}
        searchable
        searchPlaceholder="Buscar moneda..."
        selected=""
        onSelect={(currency) => change([...rows, { currency, value: '' }])}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  wrap: { gap: t.spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm },
  currency: {
    minWidth: 72,
    fontSize: t.typeScale.body.fontSize,
    fontFamily: fontFamilies.bodySemiBold,
    color: t.palette.textPrimary,
  },
  field: { flex: 1 },
  hint: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
}));

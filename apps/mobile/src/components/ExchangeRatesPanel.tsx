import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { acceptedCurrencies, MAX_EXTRA_CURRENCIES, type UserProfile } from '@turnos/core';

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

/**
 * Una fila por moneda aceptada (sin la base). Si las tasas eran de otra base, las monedas se
 * conservan con la tasa vacía para cargarla de nuevo.
 */
function rowsFrom(settings: BusinessSettings | null): RateRow[] {
  if (!settings) return [];
  const saved = settings.exchangeRates ?? null;
  const current = saved?.base === settings.baseCurrency ? saved.rates : {};
  return acceptedCurrencies(settings.baseCurrency, saved)
    .slice(1)
    .map((currency) => ({
      currency,
      value: current[currency] ? formatRate(current[currency]) : '',
    }));
}

/**
 * Monedas aceptadas por el negocio: la base más hasta MAX_EXTRA_CURRENCIES monedas, cada una con
 * su tasa contra la base (business_config.exchange_rates). Son las monedas que se ofrecen en el
 * precio de un servicio y en un cobro. La tasa solo sirve para MOSTRAR totales aproximados en la
 * base (F9): los cobros se guardan en su moneda. Se guardan por RPC y requieren conexión.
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
      if (Number.isNaN(micro)) invalid.push(`Escribe la tasa de ${row.currency}: un número mayor a 0`);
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
  const full = rows.length >= MAX_EXTRA_CURRENCIES;
  const baseLabel = base || 'la moneda base';

  return (
    <View style={styles.wrap}>
      <Text style={styles.hint}>
        Además de {baseLabel}, puedes aceptar hasta {MAX_EXTRA_CURRENCIES} monedas. Son las que se
        ofrecen en el precio de los servicios y en los cobros. La tasa solo sirve para mostrar
        totales aproximados en {baseLabel}: cada cobro se guarda en su moneda.
      </Text>

      <Text style={styles.currency}>{base ? `${base} · moneda base` : 'Moneda base sin definir'}</Text>

      {stale ? (
        <FormHint
          text={`Cambiaste la moneda base a ${base}. Carga de nuevo la tasa de cada moneda contra ${base} y guarda.`}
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

      {rows.length === 0 ? (
        <Text style={styles.hint}>Por ahora solo se acepta {baseLabel}.</Text>
      ) : null}

      {errors.map((msg) => (
        <FormHint key={msg} text={msg} variant="error" />
      ))}
      {saved ? <FormHint text="Monedas guardadas." /> : null}
      {full ? (
        <FormHint text={`Llegaste al límite de ${MAX_EXTRA_CURRENCIES} monedas además de la base.`} />
      ) : null}

      <Button
        variant="secondary"
        label="Agregar moneda"
        onPress={() => setPickerOpen(true)}
        disabled={!settings || busy || full}
      />
      <Button
        variant="primary"
        label={busy ? 'Guardando…' : 'Guardar monedas'}
        onPress={() => void onSave()}
        disabled={!settings || busy || !(dirty || stale)}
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

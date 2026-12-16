import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { recordPayment, type PaymentMethod } from '../../../../src/appointments/paymentRepository';
import {
  ONLY_BASE_CURRENCY_HINT,
  useBusinessCurrencies,
} from '../../../../src/business/businessSettingsRepository';
import { BASE_CURRENCY_UNAVAILABLE_MESSAGE } from '../../../../src/services/serviceRepository';
import { Chip } from '../../../../src/components/atoms';
import { FormGroup, FormHint, FormLabel, FormScreen } from '../../../../src/components/forms';
import { MoneyField } from '../../../../src/components/MoneyField';
import { createStyles } from '../../../../src/theme';
import { parseMoneyInput } from '../../../../src/lib/money';
import { useFormSubmit } from '../../../../src/lib/useFormSubmit';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'card', label: 'Tarjeta' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'other', label: 'Otro' },
];

function currencyHint(currency: string, baseCurrency: string | null, accepted: string[]): string {
  if (!baseCurrency) return BASE_CURRENCY_UNAVAILABLE_MESSAGE;
  // F9: el cobro se guarda en la moneda en que se hizo; la conversión es solo visual.
  if (currency !== baseCurrency) {
    return `Se guarda en ${currency}. El total en ${baseCurrency} se calcula con las tasas de Ajustes.`;
  }
  const text = `Moneda base del negocio: ${baseCurrency}`;
  return accepted.length > 1 ? text : `${text}. ${ONLY_BASE_CURRENCY_HINT}`;
}

/** Pantalla modal — Registrar cobro de un turno. Solo owner (lo revalida el repositorio). */
export default function RecordPaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  // Sin moneda base conocida no se puede registrar el cobro (F5): nunca se asume 'ARS'.
  const { baseCurrency: base, accepted } = useBusinessCurrencies(profile);
  const baseCurrency = base || null;
  const [pickedCurrency, setCurrency] = useState<string | null>(null);
  const currency = pickedCurrency ?? baseCurrency ?? '';
  const { busy, errors, submit } = useFormSubmit('No se pudo registrar el cobro.');
  const styles = useStyles();

  const onSave = () =>
    submit(async () => {
      if (!profile || !id || !baseCurrency) return;
      // "45,00" o "45.00" → enteros de la unidad mínima (4500).
      await recordPayment(profile, {
        appointmentId: id,
        amount: parseMoneyInput(amount),
        currency,
        method,
      });
      void syncNow();
      router.back();
    });

  return (
    <FormScreen
      title="Registrar cobro"
      errors={errors}
      submitLabel="Registrar cobro"
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!profile || !baseCurrency}
    >
      <FormGroup>
        <FormLabel label="Monto" required />
        <MoneyField
          value={amount}
          onChangeText={setAmount}
          currency={currency}
          onCurrencyChange={setCurrency}
          accepted={accepted}
          title="Moneda del cobro"
        />
        <FormHint
          text={currencyHint(currency, baseCurrency, accepted)}
          variant={baseCurrency ? 'default' : 'error'}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Método" />
        <View style={styles.methods}>
          {METHODS.map((m) => (
            <Chip
              key={m.value}
              label={m.label}
              selected={method === m.value}
              onPress={() => setMethod(m.value)}
            />
          ))}
        </View>
      </FormGroup>

    </FormScreen>
  );
}

const useStyles = createStyles((t) => ({
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
}));

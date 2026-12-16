import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { recordPayment, type PaymentMethod } from '../../../../src/appointments/paymentRepository';
import { useBusinessSettings } from '../../../../src/business/businessSettingsRepository';
import { BASE_CURRENCY_UNAVAILABLE_MESSAGE } from '../../../../src/services/serviceRepository';
import { Chip } from '../../../../src/components/atoms';
import {
  FieldWithSuffix,
  FormGroup,
  FormHint,
  FormLabel,
  FormScreen,
  FormSelect,
} from '../../../../src/components/forms';
import { SelectModal } from '../../../../src/components/modals';
import {
  CURRENCY_OPTIONS,
  currencyDisplay,
} from '../../../../src/components/modals/currencyOptions';
import { createStyles } from '../../../../src/theme';
import { parseMoneyInput } from '../../../../src/lib/money';
import { useFormSubmit } from '../../../../src/lib/useFormSubmit';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'card', label: 'Tarjeta' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'other', label: 'Otro' },
];

/** Pantalla modal — Registrar cobro de un turno. Solo owner (lo revalida el repositorio). */
export default function RecordPaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  // Sin moneda base conocida no se puede registrar el cobro (F5): nunca se asume 'ARS'.
  const baseCurrency = useBusinessSettings(profile)?.baseCurrency || null;
  const [pickedCurrency, setCurrency] = useState<string | null>(null);
  const currency = pickedCurrency ?? baseCurrency ?? '';
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const { busy, errors, submit } = useFormSubmit('No se pudo registrar el cobro.');
  const styles = useStyles();

  const differsFromBase =
    baseCurrency !== null && currency.trim().toUpperCase() !== baseCurrency.trim().toUpperCase();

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
      overlay={
        <SelectModal
          visible={currencyOpen}
          title="Moneda del cobro"
          options={CURRENCY_OPTIONS}
          searchable
          searchPlaceholder="Buscar moneda..."
          selected={currency}
          onSelect={setCurrency}
          onClose={() => setCurrencyOpen(false)}
        />
      }
    >
      <FormGroup>
        <FormLabel label="Monto" required />
        <FieldWithSuffix
          value={amount}
          onChangeText={setAmount}
          suffix={currency}
          placeholder="0,00"
          keyboardType="decimal-pad"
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

      <FormGroup>
        <FormLabel label="Moneda" />
        <FormSelect
          value={currencyDisplay(currency)}
          placeholder="Elegir moneda"
          onPress={() => setCurrencyOpen(true)}
        />
        {baseCurrency ? (
          <FormHint text={`Moneda base del negocio: ${baseCurrency}`} />
        ) : (
          <FormHint text={BASE_CURRENCY_UNAVAILABLE_MESSAGE} variant="error" />
        )}
      </FormGroup>

      {differsFromBase ? (
        // F9: el cobro se guarda en la moneda en que se hizo; la conversión es solo visual.
        <FormHint
          text={`Se guarda en ${currency.toUpperCase()}. El total en ${baseCurrency} se calcula con las tasas de Ajustes.`}
        />
      ) : null}
    </FormScreen>
  );
}

const useStyles = createStyles((t) => ({
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
}));

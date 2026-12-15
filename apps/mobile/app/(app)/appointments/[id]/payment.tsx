import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import {
  PaymentValidationError,
  recordPayment,
  type PaymentMethod,
} from '../../../../src/appointments/paymentRepository';
import { useBusinessSettings } from '../../../../src/business/businessSettingsRepository';
import { BASE_CURRENCY_UNAVAILABLE_MESSAGE } from '../../../../src/services/serviceRepository';
import { AppScreen } from '../../../../src/components/AppScreen';
import { Button, Chip } from '../../../../src/components/atoms';
import {
  FieldWithSuffix,
  FormFooter,
  FormGroup,
  FormHeaderRow,
  FormHint,
  FormLabel,
  FormSelect,
} from '../../../../src/components/forms';
import { SelectModal } from '../../../../src/components/modals';
import {
  CURRENCY_OPTIONS,
  currencyDisplay,
} from '../../../../src/components/modals/currencyOptions';
import { createStyles } from '../../../../src/theme';
import { parseMoneyInput } from '../../../../src/lib/money';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'card', label: 'Tarjeta' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'other', label: 'Otro' },
];

/** Convierte "45,00" o "45.00" a enteros de la unidad mínima (4500). */
function parseAmountToMinorUnits(input: string): number {
  return parseMoneyInput(input);
}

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
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const styles = useStyles();

  const differsFromBase =
    baseCurrency !== null && currency.trim().toUpperCase() !== baseCurrency.trim().toUpperCase();

  const onSave = async () => {
    if (!profile || !id || !baseCurrency) return;
    setBusy(true);
    setErrors([]);
    try {
      await recordPayment(profile, {
        appointmentId: id,
        amount: parseAmountToMinorUnits(amount),
        currency,
        method,
      });
      void syncNow();
      router.back();
    } catch (e) {
      if (e instanceof PaymentValidationError) setErrors(e.messages);
      else setErrors([e instanceof Error ? e.message : 'No se pudo registrar el cobro.']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppScreen header={false}>
      <FormHeaderRow title="Registrar cobro" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.body}>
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

        {errors.map((msg) => (
          <FormHint key={msg} text={msg} variant="error" />
        ))}
      </ScrollView>

      <View style={styles.footerWrap}>
        <FormFooter>
          <Button
            variant="primary"
            label={busy ? 'Guardando…' : 'Registrar cobro'}
            onPress={() => void onSave()}
            disabled={busy || !profile || !baseCurrency}
          />
          <Button variant="secondary" label="Cancelar" onPress={() => router.back()} />
        </FormFooter>
      </View>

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
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  body: { padding: t.spacing.xl, gap: t.spacing.xs },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
  footerWrap: { paddingBottom: t.spacing.lg },
}));

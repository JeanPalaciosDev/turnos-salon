import { useEffect, useState } from 'react';
import { Alert, Keyboard, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { canViewPayments, sumCollectedByCurrency } from '@turnos/core';

import { useAuth } from '../../../../src/auth/AuthProvider';
import {
  type AppointmentDetail,
  loadAppointmentDetail,
} from '../../../../src/appointments/appointmentDetail';
import {
  PAYMENT_METHODS,
  paymentMethodLabel,
} from '../../../../src/appointments/paymentMethods';
import {
  observePaymentsForAppointment,
  type PaymentMethod,
  recordPayment,
  voidPayment,
} from '../../../../src/appointments/paymentRepository';
import {
  useBusinessCurrencies,
  useBusinessSettings,
} from '../../../../src/business/businessSettingsRepository';
import { toLinePayment } from '../../../../src/commissions/commissionInputs';
import { AppText, Card, Chip, IconButton, LinkText } from '../../../../src/components/atoms';
import {
  FieldWithSuffix,
  FormGroup,
  FormHint,
  FormLabel,
  FormScreen,
} from '../../../../src/components/forms';
import { StatRow } from '../../../../src/components/lists';
import { ConfirmModal } from '../../../../src/components/modals';
import type { PaymentModel } from '../../../../src/database';
import { formatIsoDateLong, instantParts, todayIso } from '../../../../src/lib/clock';
import { describeAmounts } from '../../../../src/lib/currencyDisplay';
import { useFormatTime } from '../../../../src/lib/hourFormat';
import { formatMoney, parseMoneyInput } from '../../../../src/lib/money';
import { useFormSubmit } from '../../../../src/lib/useFormSubmit';
import { useObservableLoaded } from '../../../../src/lib/useObservable';
import { BASE_CURRENCY_UNAVAILABLE_MESSAGE } from '../../../../src/services/serviceRepository';
import { createStyles } from '../../../../src/theme';

/** Servicio del turno con sus cobros. Sin id: turno anterior sin servicios. */
type PayableLine = {
  id?: string;
  name: string;
  workerName?: string;
  payments: PaymentModel[];
};

const lineKey = (line: PayableLine) => line.id ?? 'turno';
const lineLabel = (line: PayableLine) => [line.name, line.workerName].filter(Boolean).join(' · ');

/** Reparte los cobros entre los servicios; los que no dicen cuál pagan quedan en `whole`. */
function payableLines(detail: AppointmentDetail | null, payments: PaymentModel[]) {
  if (!detail) return { lines: [], whole: [] };
  if (detail.lines.length === 0) return { lines: [{ name: 'Turno', payments }], whole: [] };
  const known = new Set(detail.lines.map((line) => line.id));
  const isWhole = (p: PaymentModel) => !p.appointmentServiceId || !known.has(p.appointmentServiceId);
  // Con un solo servicio no hay duda de cuál pagaron.
  const isOnly = detail.lines.length === 1;
  const lines: PayableLine[] = detail.lines.map((line) => ({
    id: line.id,
    name: line.serviceName,
    workerName: line.workerName,
    payments: isOnly ? payments : payments.filter((p) => p.appointmentServiceId === line.id),
  }));
  return { lines, whole: isOnly ? [] : payments.filter(isWhole) };
}

function submitLabel(count: number): string {
  if (count === 0) return 'Escribe un monto';
  return count === 1 ? 'Registrar cobro' : `Registrar ${count} cobros`;
}

/**
 * Cobros de un turno, como una cuenta: se escribe cuánto se cobra por cada servicio, se ve el total
 * para el cliente y una sola acción registra un cobro por servicio. Debajo de cada servicio están
 * los que ya se hicieron. No usa el precio del catálogo: es solo una aproximación (decisión de
 * Jean, 2026-12-23). Solo owner (lo revalida el repositorio).
 */
export default function AppointmentPaymentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const styles = useStyles();
  const [detail, setDetail] = useState<AppointmentDetail | null>(null);
  const { busy, errors, setErrors, submit } = useFormSubmit('No se pudo registrar el cobro.');

  const canSee = profile !== null && canViewPayments(profile);
  const { value: payments, loaded: paymentsLoaded } = useObservableLoaded(
    () => (profile && id && canSee ? observePaymentsForAppointment(profile, id) : undefined),
    [profile?.id, id, canSee],
    [] as PaymentModel[],
  );

  useEffect(() => {
    if (!profile || !id || !canSee) return;
    let alive = true;
    loadAppointmentDetail(profile, id).then(
      (loaded) => alive && setDetail(loaded),
      (e: unknown) =>
        alive && setErrors([e instanceof Error ? e.message : 'No se pudo cargar el turno.']),
    );
    return () => {
      alive = false;
    };
  }, [profile, id, canSee, setErrors]);

  // Sin moneda base conocida no se puede registrar el cobro (F5): nunca se asume 'ARS'.
  const { baseCurrency, accepted } = useBusinessCurrencies(profile);
  const rates = useBusinessSettings(profile)?.exchangeRates ?? null;
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  // Servicios ya cobrados en los que se pidió agregar otro cobro.
  const [reopened, setReopened] = useState<string[]>([]);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  // Cobro que se va a anular: espera la confirmación.
  const [toVoid, setToVoid] = useState<{ payment: PaymentModel; label: string } | null>(null);

  const ready = detail !== null && paymentsLoaded && baseCurrency !== '';
  const currency = pickedCurrency ?? baseCurrency;
  const { lines, whole } = payableLines(detail, payments);
  // Un campo vacío no se cobra.
  const parts = lines
    .filter((line) => typed[lineKey(line)]?.trim())
    .map((line) => ({ line, amount: parseMoneyInput(typed[lineKey(line)] ?? '') }));
  const isValid = parts.length > 0 && parts.every(({ amount }) => amount > 0);
  const total = parts.reduce((sum, { amount }) => sum + (amount > 0 ? amount : 0), 0);

  const onSave = () =>
    submit(async () => {
      if (!profile || !id) return;
      Keyboard.dismiss();
      await recordPayment(profile, {
        appointmentId: id,
        currency,
        method,
        parts: parts.map(({ line, amount }) => ({ lineId: line.id, amount })),
      });
      // Se queda en la pantalla: los cobros aparecen bajo su servicio y se puede registrar otro.
      setTyped({});
      setReopened([]);
      // Vuelve a la moneda base: que el próximo cobro no salga en otra por descuido.
      setPickedCurrency(null);
      void syncNow();
    });

  const confirmVoid = async () => {
    const payment = toVoid?.payment;
    setToVoid(null);
    if (!profile || !payment) return;
    try {
      await voidPayment(profile, payment.id);
      void syncNow();
    } catch (e) {
      Alert.alert('No se pudo anular el cobro', e instanceof Error ? e.message : undefined);
    }
  };

  return (
    <FormScreen
      title="Cobrar turno"
      errors={errors}
      submitLabel={submitLabel(ready ? parts.length : 1)}
      busy={busy}
      onSubmit={onSave}
      submitDisabled={!ready || !isValid}
      cancelLabel="Volver"
      overlay={
        <ConfirmModal
          visible={toVoid !== null}
          title="¿Anular este cobro?"
          message={
            toVoid
              ? `${formatMoney(toVoid.payment.amount, toVoid.payment.currency)} (${paymentMethodLabel(toVoid.payment.method).toLowerCase()}) de ${toVoid.label}. Dejará de contar en el turno, el cierre del día y las estadísticas.`
              : ''
          }
          confirmLabel="Anular cobro"
          cancelLabel="Volver"
          onConfirm={() => void confirmVoid()}
          onCancel={() => setToVoid(null)}
        />
      }
    >
      {detail ? (
        <AppText tone="secondary">
          {detail.clientName} · {formatIsoDateLong(detail.appointment.date)}
        </AppText>
      ) : null}
      {baseCurrency ? null : <FormHint text={BASE_CURRENCY_UNAVAILABLE_MESSAGE} variant="error" />}

      {ready ? (
        <View style={styles.cards}>
          {lines.map((line) => {
            const key = lineKey(line);
            return (
              <LineCard
                key={key}
                line={line}
                // Ya cobrado: el campo se pide aparte, para no repetir un cobro por error.
                isOpen={line.payments.length === 0 || reopened.includes(key)}
                onOpen={() => setReopened((prev) => [...prev, key])}
                text={typed[key] ?? ''}
                onChangeText={(text) => setTyped((prev) => ({ ...prev, [key]: text }))}
                currency={currency}
                onVoid={(payment) => setToVoid({ payment, label: lineLabel(line) })}
              />
            );
          })}
          {whole.length > 0 ? (
            <Card style={styles.card}>
              <AppText variant="h3">Todo el turno</AppText>
              <AppText variant="small" tone="secondary">
                Cobros que no indican qué servicio pagaron.
              </AppText>
              <PaymentRows
                payments={whole}
                onVoid={(payment) => setToVoid({ payment, label: 'todo el turno' })}
              />
            </Card>
          ) : null}

          <Card style={styles.card}>
            <View style={styles.row}>
              <AppText variant="h3">Total a cobrar</AppText>
              <AppText variant="h2">{formatMoney(total, currency)}</AppText>
            </View>
            {payments.length > 0 ? (
              <StatRow
                label="Ya cobrado"
                value={
                  describeAmounts(
                    sumCollectedByCurrency(payments.map(toLinePayment)),
                    rates,
                    baseCurrency,
                  ).text
                }
                inCard
              />
            ) : null}
          </Card>
        </View>
      ) : null}

      {accepted.length > 1 ? (
        <FormGroup>
          <FormLabel label="Moneda" />
          <View style={styles.chips}>
            {accepted.map((code) => (
              <Chip
                key={code}
                label={code}
                selected={currency === code}
                onPress={() => setPickedCurrency(code)}
              />
            ))}
          </View>
        </FormGroup>
      ) : null}
      <FormGroup>
        <FormLabel label="Método" />
        <View style={styles.chips}>
          {PAYMENT_METHODS.map((m) => (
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

/** Un servicio: cuánto se cobra ahora y los cobros que ya tiene. */
function LineCard({
  line,
  isOpen,
  onOpen,
  text,
  onChangeText,
  currency,
  onVoid,
}: {
  line: PayableLine;
  isOpen: boolean;
  onOpen: () => void;
  text: string;
  onChangeText: (text: string) => void;
  currency: string;
  onVoid: (payment: PaymentModel) => void;
}) {
  const styles = useStyles();
  const isInvalid = text.trim() !== '' && !(parseMoneyInput(text) > 0);

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.info}>
          <AppText variant="h3">{line.name}</AppText>
          {line.workerName ? (
            <AppText variant="small" tone="secondary">
              {line.workerName}
            </AppText>
          ) : null}
        </View>
        {isOpen ? (
          <View style={styles.amount}>
            <FieldWithSuffix
              value={text}
              onChangeText={onChangeText}
              suffix={currency}
              placeholder="0"
              keyboardType="decimal-pad"
              accessibilityLabel={`Monto de ${lineLabel(line)}`}
            />
          </View>
        ) : (
          <LinkText label="Otro cobro" onPress={onOpen} />
        )}
      </View>
      {isInvalid ? <FormHint text="Escribe un monto mayor que 0 o deja el campo vacío." variant="error" /> : null}
      <PaymentRows payments={line.payments} onVoid={onVoid} />
    </Card>
  );
}

/** Cobros ya registrados, más recientes primero, cada uno con su anulación. */
function PaymentRows({
  payments,
  onVoid,
}: {
  payments: PaymentModel[];
  onVoid: (payment: PaymentModel) => void;
}) {
  const { profile } = useAuth();
  const timeZone = useBusinessSettings(profile)?.timezone;
  const formatTime = useFormatTime();
  const styles = useStyles();

  const when = (paidAt: number) => {
    const { date, time } = instantParts(paidAt, timeZone);
    return `${date === todayIso(timeZone) ? 'Hoy' : formatIsoDateLong(date)}, ${formatTime(time)}`;
  };

  return payments.map((payment) => (
    <View key={payment.id} style={[styles.row, styles.payment]}>
      <View style={styles.info}>
        <AppText>{formatMoney(payment.amount, payment.currency)}</AppText>
        <AppText variant="small" tone="secondary">
          {paymentMethodLabel(payment.method)} · {when(payment.paidAt)}
        </AppText>
      </View>
      <IconButton
        icon="✕"
        variant="danger"
        onPress={() => onVoid(payment)}
        accessibilityLabel={`Anular el cobro de ${formatMoney(payment.amount, payment.currency)}`}
      />
    </View>
  ));
}

const useStyles = createStyles((t) => ({
  cards: { gap: t.spacing.md, marginTop: t.spacing.md, marginBottom: t.spacing.md },
  card: { padding: t.spacing.md, gap: t.spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: t.spacing.md,
  },
  info: { flex: 1, gap: t.spacing.xs },
  amount: { width: 176 },
  payment: {
    paddingTop: t.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: t.palette.borderSubtle,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
}));

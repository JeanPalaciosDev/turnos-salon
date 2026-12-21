import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { canViewPayments, occupiesSlot, sumCollectedByCurrency } from '@turnos/core';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { loadAppointmentDetail } from '../../../../src/appointments/appointmentDetail';
import { appointmentReminderMessage } from '../../../../src/appointments/reminder';
import { sendWhatsAppMessage } from '../../../../src/lib/contactLinks';
import { observePaymentsForAppointment, voidPayment } from '../../../../src/appointments/paymentRepository';
import { useBusinessSettings } from '../../../../src/business/businessSettingsRepository';
import type { PaymentModel } from '../../../../src/database';
import { useObservable } from '../../../../src/lib/useObservable';
import { describeAmounts } from '../../../../src/lib/currencyDisplay';
import { formatMoney } from '../../../../src/lib/money';
import { formatIsoDateLong } from '../../../../src/lib/clock';
import { AppScreen } from '../../../../src/components';
import { Button, IconButton, ServiceTag } from '../../../../src/components/atoms';
import { DetailRow, DetailStatusBanner, SectionHeading } from '../../../../src/components/detail';
import { StatusPopover } from '../../../../src/components/agenda';
import { toAppointmentStatus } from '../../../../src/appointments/status';
import { formatTimeRange, hasOpenEnd } from '../../../../src/appointments/timeRange';
import { useAppointmentStatusChange } from '../../../../src/appointments/useAppointmentStatusChange';
import { createStyles, tabularNums } from '../../../../src/theme';

const METHOD_LABEL: Record<string, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  other: 'Otro',
};

interface DetailData {
  statusKey: string;
  clientName: string;
  workerName: string;
  serviceNames: string[];
  dateTime: string;
  /** "10:00–10:10", para el subtítulo del selector de estado. */
  timeRange: string;
  /** Para el recordatorio: los servicios reales, sin el texto de reemplazo. */
  reminder: string;
  clientPhone?: string;
}

/** Pantalla 12 — Turno, Detalle (§8.8). Conectada a datos reales. */
export default function AppointmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [data, setData] = useState<DetailData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Null mientras business_config no llegó: no se muestra un total en una moneda inventada (F5).
  const businessSettings = useBusinessSettings(profile);
  const baseCurrency = businessSettings?.baseCurrency || null;
  const businessName = businessSettings?.name;
  const styles = useStyles();
  const [statusOpen, setStatusOpen] = useState(false);
  // El detalle no observa el turno: al cambiar el estado se actualiza el banner a mano.
  const { changeStatus, confirmModal } = useAppointmentStatusChange((_, status) =>
    setData((prev) => (prev ? { ...prev, statusKey: status } : prev)),
  );

  const canSeePayments = profile ? canViewPayments(profile) : false;

  const payments = useObservable(
    () => (profile && id && canSeePayments ? observePaymentsForAppointment(profile, id) : undefined),
    [profile?.id, id, canSeePayments],
    [] as PaymentModel[],
  );

  // F9: lo cobrado se muestra en cada moneda real; el total en la base es aproximado.
  const collected = describeAmounts(
    sumCollectedByCurrency(
      payments.map((p) => ({ amount: p.amount, currency: p.currency, is_deleted: p.isDeleted })),
    ),
    businessSettings?.exchangeRates,
    baseCurrency,
  );

  // Se recarga cada vez que la pantalla vuelve a enfocarse (p. ej. tras editar el turno).
  useFocusEffect(
    useCallback(() => {
    if (!profile || !id) return;
    let alive = true;
    void (async () => {
      try {
        const { appointment: appt, serviceNames, clientName, clientPhone, workerName } =
          await loadAppointmentDetail(profile, id);
        if (!alive) return;
        setData({
          statusKey: appt.status,
          clientName,
          workerName,
          serviceNames: serviceNames.length > 0 ? serviceNames : ['Sin servicios'],
          dateTime: hasOpenEnd(appt.startTime, appt.endTime)
            ? `${formatIsoDateLong(appt.date)} · ${appt.startTime} · duración libre`
            : `${formatIsoDateLong(appt.date)} · ${formatTimeRange(appt.startTime, appt.endTime, ' – ')}`,
          timeRange: formatTimeRange(appt.startTime, appt.endTime),
          reminder: appointmentReminderMessage({
            clientName,
            date: appt.date,
            startTime: appt.startTime,
            serviceNames,
            businessName: businessName || undefined,
          }),
          clientPhone,
        });
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'No se pudo cargar el turno.');
      }
    })();
    return () => {
      alive = false;
    };
    }, [profile, id, businessName]),
  );

  const bannerStatus = toAppointmentStatus(data?.statusKey);
  // Recordatorio solo para turnos que siguen ocupando su horario; el trabajador no ve teléfonos.
  const canRemind = profile?.role === 'owner' && data !== null && occupiesSlot(bannerStatus);

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <DetailStatusBanner
          status={bannerStatus}
          onPress={data && id ? () => setStatusOpen(true) : undefined}
        />

        <DetailRow label="Cliente" value={data?.clientName ?? '—'} />
        <DetailRow label="Trabajador" value={data?.workerName ?? '—'} />
        <DetailRow label="Servicios">
          <View style={styles.tags}>
            {(data?.serviceNames ?? []).map((name) => (
              <ServiceTag key={name} label={name} />
            ))}
          </View>
        </DetailRow>
        <DetailRow label="Fecha y hora" value={data?.dateTime ?? '—'} />

        {canSeePayments ? (
          <>
            <SectionHeading
              title="Cobros"
              action={{ label: 'Registrar', onPress: () => router.push(`/(app)/appointments/${id}/payment`) }}
            />
            {payments.length > 0 ? (
              <>
                {payments.map((p) => (
                  <View key={p.id} style={styles.paymentRow}>
                    <View style={styles.paymentInfo}>
                      <Text style={styles.paymentAmount}>{formatMoney(p.amount, p.currency)}</Text>
                      <Text style={styles.paymentMeta}>{METHOD_LABEL[p.method] ?? p.method}</Text>
                    </View>
                    <IconButton
                      icon="✕"
                      variant="danger"
                      onPress={() => {
                        if (profile) void voidPayment(profile, p.id);
                      }}
                    />
                  </View>
                ))}
                {/* F9: el total va en la moneda base; si no se puede convertir, por moneda. */}
                <View style={styles.totalBox}>
                  <Text style={styles.totalLabel}>Total cobrado</Text>
                  <Text style={styles.totalValue}>{collected.baseTotal ?? collected.text}</Text>
                  {collected.baseTotalIsApprox ? (
                    <Text style={styles.totalNote}>
                      Aproximado, con las tasas de cambio de Ajustes.
                    </Text>
                  ) : null}
                  {collected.note ? <Text style={styles.totalNote}>{collected.note}</Text> : null}
                </View>
              </>
            ) : (
              <Text style={styles.paymentsEmpty}>
                Sin cobros registrados. Un turno puede cerrarse sin cobros.
              </Text>
            )}
          </>
        ) : null}

        <View style={styles.actions}>
          {canRemind ? (
            <Button
              variant="secondary"
              label="Enviar recordatorio por WhatsApp"
              onPress={() => sendWhatsAppMessage(data.clientPhone, data.reminder)}
            />
          ) : null}
          <Button
            variant="primary"
            label="Editar turno"
            onPress={() => router.push(`/(app)/appointments/${id}/edit`)}
          />
          <Button
            variant="danger-ghost"
            label="Cancelar turno"
            onPress={() => router.push(`/(app)/appointments/${id}/delete`)}
          />
        </View>
      </ScrollView>
      <StatusPopover
        visible={statusOpen}
        subtitle={data ? `${data.clientName} · ${data.timeRange}` : ''}
        current={bannerStatus}
        onSelect={(status) => {
          if (id) void changeStatus(id, bannerStatus, status);
        }}
        onClose={() => setStatusOpen(false)}
        allowCancel={profile?.role !== 'worker'}
      />
      {confirmModal}
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
  error: {
    color: t.palette.statusCancelledBorder,
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.md,
    fontSize: t.typeScale.small.fontSize,
    fontFamily: t.typeScale.small.fontFamily,
  },
  actions: {
    gap: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.xl,
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
  },
  paymentInfo: { gap: t.spacing.xs },
  paymentAmount: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textPrimary,
  },
  paymentMeta: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  totalBox: {
    marginHorizontal: t.spacing.xl,
    marginTop: t.spacing.md,
    padding: t.spacing.lg,
    gap: t.spacing.xs,
    borderRadius: t.radius.card,
    backgroundColor: t.palette.brandSoft,
  },
  totalLabel: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  totalValue: {
    fontSize: t.typeScale.figure.fontSize,
    lineHeight: t.typeScale.figure.lineHeight,
    fontFamily: t.typeScale.figure.fontFamily,
    color: t.palette.textPrimary,
    ...tabularNums,
  },
  totalNote: {
    fontSize: t.typeScale.micro.fontSize,
    lineHeight: t.typeScale.micro.lineHeight,
    fontFamily: t.typeScale.micro.fontFamily,
    color: t.palette.textSecondary,
  },
  paymentsEmpty: {
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.md,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textMuted,
  },
}));

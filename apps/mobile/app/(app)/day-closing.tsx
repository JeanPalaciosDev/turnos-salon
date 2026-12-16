import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { dayClosingShareText, summarizeDayClosing } from '@turnos/core';

import { useAuth } from '../../src/auth/AuthProvider';
import { useBusinessCurrencies } from '../../src/business/businessSettingsRepository';
import { AppScreen } from '../../src/components';
import { WeekNav } from '../../src/components/agenda';
import { Button, LinkText } from '../../src/components/atoms';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import { FormFooter, FormHint } from '../../src/components/forms';
import { SummaryCard } from '../../src/components/lists';
import { Calendar, ModalPanel } from '../../src/components/modals';
import {
  closeDay,
  type DayClosingView,
  loadDayClosing,
  refreshDayClosingFromCurrent,
  updateDayClosing,
} from '../../src/dayClosings/dayClosingRepository';
import {
  type DayClosingLineForm,
  DayClosingWorkerRow,
  toLineForm,
  toLineInput,
} from '../../src/dayClosings/DayClosingWorkerRow';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import { addDays, dateToIso, formatIsoDateLong, isoToDate, todayIso } from '../../src/lib/clock';
import { sendWhatsAppMessage } from '../../src/lib/contactLinks';
import { describeAmounts } from '../../src/lib/currencyDisplay';
import { formatMoney } from '../../src/lib/money';
import { useFormSubmit } from '../../src/lib/useFormSubmit';
import { createStyles } from '../../src/theme';

/**
 * Cierre del día (spec cierre-del-dia, R2–R4 y R6). Solo el dueño. Sin cierre muestra la propuesta
 * con los datos actuales; cerrado, lo guardado con las tasas congeladas del día. Funciona sin red:
 * se guarda local y viaja por el sync.
 */
export default function DayClosingScreen() {
  const { profile, syncNow } = useAuth();
  const timeZone = useBusinessTimezone(profile);
  const { accepted } = useBusinessCurrencies(profile);
  const styles = useStyles();

  const today = todayIso(timeZone);
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarDate, setCalendarDate] = useState<Date | undefined>(undefined);

  const [view, setView] = useState<DayClosingView | null>(null);
  const [forms, setForms] = useState<DayClosingLineForm[]>([]);
  const { busy, errors, setErrors, submit } = useFormSubmit('No se pudo guardar el cierre del día.');

  /** Carga el día; `isActive` evita pisar el estado si la pantalla ya cambió de fecha. */
  const load = useCallback(
    (isActive: () => boolean = () => true) => {
      if (profile?.role !== 'owner') return;
      loadDayClosing(profile, date)
        .then((result) => {
          if (!isActive()) return;
          setView(result);
          setForms(result.lines.map(toLineForm));
        })
        .catch((e: unknown) => {
          if (isActive()) setErrors([e instanceof Error ? e.message : 'No se pudo cargar el día.']);
        });
    },
    [profile, date, setErrors],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setErrors([]);
      load(() => active);
      return () => {
        active = false;
      };
    }, [load, setErrors]),
  );

  if (profile && profile.role !== 'owner') {
    return <Redirect href="/(app)/agenda" />;
  }

  const base = view?.base_currency ?? '';
  const rates = view?.exchange_rates ?? null;
  const closed = Boolean(view?.closingId);
  const pending = view?.pending_appointments ?? [];

  const inputs = forms.map(toLineInput);
  // Mientras se escribe, un monto ilegible cuenta como 0 en el resumen y en el texto compartido.
  const amounts = inputs.map((i) => ({
    worked: i.worked,
    commission_final: Number.isFinite(i.commissionFinal) ? i.commissionFinal : 0,
    commission_currency: i.commissionCurrency,
    salary: Number.isFinite(i.salary) ? i.salary : 0,
    salary_currency: i.salaryCurrency,
  }));
  const summary = view ? summarizeDayClosing(view, amounts) : null;
  const show = (amounts: Record<string, number> | undefined) => {
    const display = describeAmounts(amounts ?? {}, rates, base || null, '\n');
    return { value: display.baseTotal ?? display.text, display };
  };
  const collected = show(summary?.collected);
  const commissions = show(summary?.commissions);
  const salaries = show(summary?.salaries);
  const net = show(summary?.net);
  const totals = [collected, commissions, salaries, net].map((t) => t.display);
  const conversionNote =
    totals.find((d) => d.note)?.note ??
    (totals.some((d) => d.baseTotalIsApprox)
      ? `Los montos en otras monedas se convierten a ${base} con las tasas ${closed ? 'del día del cierre' : 'de Ajustes'}.`
      : null);

  const patchLine = (workerId: string, patch: Partial<DayClosingLineForm>) =>
    setForms((current) => current.map((f) => (f.line.worker_id === workerId ? { ...f, ...patch } : f)));

  const afterSave = () => {
    void syncNow();
    load();
  };

  const onPrimary = () =>
    submit(async () => {
      if (!profile || !view) return;
      if (view.closingId) {
        await updateDayClosing(profile, view.closingId, inputs);
      } else {
        await closeDay(profile, date, inputs);
      }
      afterSave();
    });

  const onRefresh = () =>
    submit(async () => {
      if (!profile || !view?.closingId) return;
      await refreshDayClosingFromCurrent(profile, view.closingId);
      afterSave();
    });

  const onShare = () => {
    if (!summary) return;
    sendWhatsAppMessage(
      undefined,
      dayClosingShareText({
        dateLabel: formatIsoDateLong(date),
        base_currency: base,
        summary,
        lines: amounts.map((line, i) => ({
          ...line,
          worker_name: forms[i]?.line.worker_name ?? '',
          note: forms[i]?.note,
        })),
        format: formatMoney,
      }),
    );
  };

  const moveDays = (days: number) => setPicked(dateToIso(addDays(isoToDate(date), days)));
  const status = closed ? 'Día cerrado' : 'Sin cerrar';

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <HomeHeader greeting="Cierre del día" subgreeting={status} />
        <WeekNav
          title={formatIsoDateLong(date)}
          onPrev={() => moveDays(-1)}
          onNext={() => moveDays(1)}
          onCalendar={() => {
            setCalendarDate(isoToDate(date));
            setCalendarOpen(true);
          }}
          unit="día"
        />

        {pending.length > 0 ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              {pending.length === 1
                ? 'Hay 1 turno sin terminar.'
                : `Hay ${pending.length} turnos sin terminar.`}{' '}
              Para cerrar el día, todos deben estar Finalizados, Ausentes o Cancelados.
            </Text>
            {pending.map((appointment) => (
              <LinkText
                key={appointment.id}
                label={`Ver turno de las ${appointment.startTime}`}
                onPress={() => router.push(`/(app)/appointments/${appointment.id}`)}
              />
            ))}
          </View>
        ) : null}

        <SummaryCard
          rows={[
            { label: 'Cobrado', value: collected.value },
            ...(view?.commissions_enabled === false ? [] : [{ label: 'Comisiones', value: commissions.value }]),
            { label: 'Salarios', value: salaries.value },
          ]}
          total={{ label: 'Neto', value: net.value }}
        />
        {conversionNote ? <Text style={styles.note}>{conversionNote}</Text> : null}

        <SectionHeading title="Trabajadores" />
        {view && forms.length === 0 ? (
          <Text style={styles.empty}>No hay trabajadores activos.</Text>
        ) : null}
        {forms.map((form) => (
          <DayClosingWorkerRow
            key={form.line.worker_id}
            form={form}
            onChange={(patch) => patchLine(form.line.worker_id, patch)}
            accepted={accepted}
            baseCurrency={base}
            rates={rates}
            commissionsEnabled={view?.commissions_enabled ?? false}
          />
        ))}

        <View style={styles.errors}>
          {errors.map((msg) => (
            <FormHint key={msg} text={msg} variant="error" />
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <FormFooter>
          <Button
            variant="primary"
            label={busy ? 'Guardando…' : closed ? 'Guardar cambios' : 'Cerrar día'}
            onPress={() => void onPrimary()}
            disabled={busy || !view || (!closed && pending.length > 0)}
          />
          {closed ? (
            <>
              <Button variant="secondary" label="Compartir por WhatsApp" onPress={onShare} disabled={busy} />
              <Button
                variant="secondary"
                label="Actualizar con los datos actuales"
                onPress={() => void onRefresh()}
                disabled={busy}
              />
            </>
          ) : null}
        </FormFooter>
      </View>

      <ModalPanel visible={calendarOpen} onClose={() => setCalendarOpen(false)} placement="center">
        <Calendar
          selected={calendarDate}
          onSelect={setCalendarDate}
          allowPast={true}
          todayIso={today}
          onCancel={() => setCalendarOpen(false)}
          onConfirm={() => {
            if (calendarDate) setPicked(dateToIso(calendarDate));
            setCalendarOpen(false);
          }}
        />
      </ModalPanel>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  notice: {
    marginHorizontal: t.spacing.xl,
    marginTop: t.spacing.sm,
    padding: t.spacing.lg,
    gap: t.spacing.sm,
    borderRadius: t.radius.card,
    backgroundColor: t.palette.brandSoft,
  },
  noticeText: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textPrimary,
  },
  note: {
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  empty: {
    padding: t.spacing.xl,
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
    textAlign: 'center',
  },
  errors: { paddingHorizontal: t.spacing.xl },
  footer: { paddingHorizontal: t.spacing.xl, paddingBottom: t.spacing.lg },
}));

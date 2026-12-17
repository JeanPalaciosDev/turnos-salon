import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { type CurrencyAmounts, dayClosingShareText, summarizeDayClosing } from '@turnos/core';

import { useAuth } from '../../src/auth/AuthProvider';
import { useBusinessCurrencies } from '../../src/business/businessSettingsRepository';
import { AppScreen } from '../../src/components';
import { WeekNav } from '../../src/components/agenda';
import { Button, LinkText } from '../../src/components/atoms';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import { FormFooter, FormHint, MenuActionList } from '../../src/components/forms';
import { CurrencySummaryCard } from '../../src/components/lists';
import { Calendar, ModalPanel, PickerModalHeader } from '../../src/components/modals';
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
import { DayClosingWorkerSummary } from '../../src/dayClosings/DayClosingWorkerSummary';
import { useBusinessTimezone } from '../../src/lib/businessConfig';
import { addDays, dateToIso, formatIsoDateLong, isoToDate, todayIso } from '../../src/lib/clock';
import { sendWhatsAppMessage } from '../../src/lib/contactLinks';
import { formatMoney } from '../../src/lib/money';
import { useFormSubmit } from '../../src/lib/useFormSubmit';
import { createStyles } from '../../src/theme';

/** Sin los montos ilegibles (NaN) que deja un campo a medio escribir. */
function finiteAmounts(amounts: CurrencyAmounts): CurrencyAmounts {
  return Object.fromEntries(Object.entries(amounts).filter(([, amount]) => Number.isFinite(amount)));
}

/**
 * Cierre del día (spec cierre-del-dia, R2–R4 y R6). Solo el dueño. Sin cierre muestra el formulario
 * con la propuesta armada con los datos actuales. Cerrado, abre el detalle de solo lectura (quién
 * trabajó y cuánto se le pagó, con las tasas congeladas del día); "Editar cierre" pasa al
 * formulario. Funciona sin red: se guarda local y viaja por el sync.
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
  const [actionsOpen, setActionsOpen] = useState(false);
  /** Un día cerrado se abre en detalle; true mientras se editan sus datos. */
  const [editing, setEditing] = useState(false);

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
          setForms(result.lines.map((line) => toLineForm(line, result.base_currency)));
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
  const readOnly = closed && !editing;
  const workedLines = (view?.lines ?? []).filter((line) => line.worked);
  const notWorked = (view?.lines ?? []).filter((line) => !line.worked).map((line) => line.worker_name);
  const commissionsEnabled = view?.commissions_enabled ?? false;

  const inputs = forms.map(toLineInput);
  // Mientras se escribe, un monto ilegible cuenta como 0 en el resumen y en el texto compartido.
  const amounts = inputs.map((i) => ({
    worked: i.worked,
    commission_paid: finiteAmounts(i.commissionPaid),
    salary_paid: finiteAmounts(i.salaryPaid),
  }));
  const summary = view ? summarizeDayClosing(view, amounts) : null;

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
        setEditing(false);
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

  /** Descarta lo editado y vuelve al detalle del día cerrado. */
  const onCancelEdit = () => {
    if (view) setForms(view.lines.map((line) => toLineForm(line, view.base_currency)));
    setErrors([]);
    setEditing(false);
  };

  const goTo = (iso: string) => {
    setEditing(false);
    setPicked(iso);
  };
  const moveDays = (days: number) => goTo(dateToIso(addDays(isoToDate(date), days)));
  const status = !closed ? 'Sin cerrar' : editing ? 'Editando el día cerrado' : 'Día cerrado';
  const primaryLabel = busy ? 'Guardando…' : !closed ? 'Cerrar día' : editing ? 'Guardar cambios' : 'Editar cierre';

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

        <CurrencySummaryCard
          rows={[
            { label: 'Cobrado', amounts: summary?.collected ?? {} },
            ...(!commissionsEnabled ? [] : [{ label: 'Comisiones', amounts: summary?.commissions ?? {} }]),
            { label: 'Salarios', amounts: summary?.salaries ?? {} },
          ]}
          total={{ label: 'Neto', amounts: summary?.net ?? {} }}
          baseCurrency={base}
          rates={rates}
          ratesSource={closed ? 'del día del cierre' : 'de Ajustes'}
        />

        <SectionHeading title="Trabajadores" />
        {readOnly ? (
          <>
            {workedLines.length === 0 ? (
              <Text style={styles.empty}>Nadie trabajó este día.</Text>
            ) : null}
            {workedLines.map((line) => (
              <DayClosingWorkerSummary
                key={line.worker_id}
                line={line}
                baseCurrency={base}
                rates={rates}
                commissionsEnabled={commissionsEnabled}
              />
            ))}
            {notWorked.length > 0 ? (
              <Text style={styles.note}>No trabajaron: {notWorked.join(', ')}.</Text>
            ) : null}
          </>
        ) : (
          <>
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
                commissionsEnabled={commissionsEnabled}
              />
            ))}
          </>
        )}

        <View style={styles.errors}>
          {errors.map((msg) => (
            <FormHint key={msg} text={msg} variant="error" />
          ))}
        </View>
      </ScrollView>

      {/* En el detalle, un solo botón: las demás acciones del día cerrado van en la hoja del ⋯. */}
      <FormFooter onMore={readOnly ? () => setActionsOpen(true) : undefined} moreDisabled={busy}>
        {editing ? (
          <Button variant="secondary" label="Cancelar" onPress={onCancelEdit} disabled={busy} />
        ) : null}
        <Button
          variant="primary"
          label={primaryLabel}
          onPress={readOnly ? () => setEditing(true) : () => void onPrimary()}
          disabled={busy || !view || (!closed && pending.length > 0)}
        />
      </FormFooter>

      <ModalPanel visible={actionsOpen} onClose={() => setActionsOpen(false)}>
        <PickerModalHeader
          title="Día cerrado"
          subtitle={formatIsoDateLong(date)}
          onClose={() => setActionsOpen(false)}
          compact
        />
        <MenuActionList
          onClose={() => setActionsOpen(false)}
          actions={[
            { label: 'Compartir por WhatsApp', icon: 'logo-whatsapp', onPress: onShare },
            { label: 'Actualizar con los datos actuales', icon: 'refresh-outline', onPress: () => void onRefresh() },
          ]}
        />
      </ModalPanel>

      <ModalPanel visible={calendarOpen} onClose={() => setCalendarOpen(false)} placement="center">
        <Calendar
          selected={calendarDate}
          onSelect={setCalendarDate}
          allowPast={true}
          todayIso={today}
          onCancel={() => setCalendarOpen(false)}
          onConfirm={() => {
            if (calendarDate) goTo(dateToIso(calendarDate));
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
}));

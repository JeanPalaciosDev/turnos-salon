import { Text, View } from 'react-native';
import type { CurrencyAmounts, ExchangeRates } from '@turnos/core';

import { MoneyField } from '../components/MoneyField';
import { FormGroup, FormHint, FormInput, FormLabel, ToggleRow } from '../components/forms';
import { describeAmounts } from '../lib/currencyDisplay';
import { formatMoneyInput, parseMoneyInput } from '../lib/money';
import { createStyles } from '../theme';
import type { DayClosingLineInput, DayClosingLineView } from './dayClosingRepository';

/** Línea de un trabajador mientras se edita: los montos como texto. */
export type DayClosingLineForm = {
  line: DayClosingLineView;
  worked: boolean;
  commission: string;
  commissionCurrency: string;
  salary: string;
  salaryCurrency: string;
  note: string;
};

export function toLineForm(line: DayClosingLineView): DayClosingLineForm {
  return {
    line,
    worked: line.worked,
    commission: formatMoneyInput(line.commission_final),
    commissionCurrency: line.commission_currency,
    salary: formatMoneyInput(line.salary),
    salaryCurrency: line.salary_currency,
    note: line.note ?? '',
  };
}

/** Para guardar. Un monto ilegible llega como NaN y el repositorio lo rechaza con su mensaje. */
export function toLineInput(form: DayClosingLineForm): DayClosingLineInput {
  return {
    workerId: form.line.worker_id,
    worked: form.worked,
    commissionFinal: form.commission.trim() ? parseMoneyInput(form.commission) : 0,
    commissionCurrency: form.commissionCurrency,
    salary: form.salary.trim() ? parseMoneyInput(form.salary) : 0,
    salaryCurrency: form.salaryCurrency,
    note: form.note,
  };
}

interface DayClosingWorkerRowProps {
  form: DayClosingLineForm;
  onChange: (patch: Partial<DayClosingLineForm>) => void;
  accepted: string[];
  baseCurrency: string;
  /** Tasas del día (congeladas si el día está cerrado). */
  rates: ExchangeRates | null;
  commissionsEnabled: boolean;
}

function amountsText(amounts: CurrencyAmounts, rates: ExchangeRates | null, base: string): string {
  const display = describeAmounts(amounts, rates, base);
  return display.baseTotal ?? display.text;
}

/** Un trabajador en el cierre: "Trabajó hoy", comisión final, salario del día y nota. */
export function DayClosingWorkerRow({
  form,
  onChange,
  accepted,
  baseCurrency,
  rates,
  commissionsEnabled,
}: DayClosingWorkerRowProps) {
  const styles = useStyles();
  const { line } = form;
  const done = line.appointments_done;
  const meta =
    done === 0
      ? 'Sin turnos finalizados'
      : `${done} ${done === 1 ? 'turno' : 'turnos'} · Cobrado ${amountsText(line.collected, rates, baseCurrency)}`;

  return (
    <View style={styles.row}>
      <Text style={styles.name}>{line.worker_name}</Text>
      <Text style={styles.meta}>{meta}</Text>

      <ToggleRow
        label="Trabajó hoy"
        value={form.worked}
        onValueChange={(worked) => onChange(worked ? { worked } : { worked, commission: '0', salary: '0' })}
      />

      {form.worked ? (
        <>
          {/* Con las comisiones desactivadas solo se registra el salario. */}
          {commissionsEnabled ? (
            <FormGroup>
              <FormLabel label="Comisión" />
              <MoneyField
                value={form.commission}
                onChangeText={(commission) => onChange({ commission })}
                currency={form.commissionCurrency}
                onCurrencyChange={(commissionCurrency) => onChange({ commissionCurrency })}
                accepted={accepted}
                title="Moneda de la comisión"
              />
              {line.commission_needs_review ? (
                <FormHint
                  variant="error"
                  text="Hay cobros en monedas sin tasa de cambio: escribe la comisión a mano."
                />
              ) : (
                <FormHint
                  text={`Según las reglas: ${amountsText(line.commission_calculated, rates, baseCurrency)}`}
                />
              )}
            </FormGroup>
          ) : null}

          <FormGroup>
            <FormLabel label="Salario del día" />
            <MoneyField
              value={form.salary}
              onChangeText={(salary) => onChange({ salary })}
              currency={form.salaryCurrency}
              onCurrencyChange={(salaryCurrency) => onChange({ salaryCurrency })}
              accepted={accepted}
              title="Moneda del salario"
            />
          </FormGroup>

          <FormGroup>
            <FormLabel label="Nota" optional />
            <FormInput
              value={form.note}
              onChangeText={(note) => onChange({ note })}
              placeholder="Ej. Se fue temprano"
            />
          </FormGroup>
        </>
      ) : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    paddingVertical: t.spacing.md,
    paddingHorizontal: t.spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSurface,
  },
  name: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  meta: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
}));

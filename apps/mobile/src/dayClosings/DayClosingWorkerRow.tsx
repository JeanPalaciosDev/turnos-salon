import { Text, View } from 'react-native';
import type { CurrencyAmounts, ExchangeRates } from '@turnos/core';

import {
  amountsFromEntries,
  entriesFromAmounts,
  MoneyAmountsField,
  type MoneyEntry,
} from '../components/MoneyAmountsField';
import { FormGroup, FormHint, FormInput, FormLabel, ToggleRow } from '../components/forms';
import { describeAmounts } from '../lib/currencyDisplay';
import { createStyles } from '../theme';
import type { DayClosingLineInput, DayClosingLineView } from './dayClosingRepository';

/** Línea de un trabajador mientras se edita: los montos como texto, una fila por moneda. */
export type DayClosingLineForm = {
  line: DayClosingLineView;
  worked: boolean;
  commission: MoneyEntry[];
  salary: MoneyEntry[];
  note: string;
};

/**
 * Sin "Trabajó hoy", los campos ocultos guardan la comisión y el salario que se mostrarán al
 * reactivarlo: los de la línea o, si la línea guardada no trabajó (vacíos), la propuesta actual.
 */
export function toLineForm(line: DayClosingLineView, baseCurrency: string): DayClosingLineForm {
  const amounts = !line.worked && line.suggested ? line.suggested : line;
  return {
    line,
    worked: line.worked,
    commission: entriesFromAmounts(amounts.commission_paid, baseCurrency),
    salary: entriesFromAmounts(amounts.salary_paid, baseCurrency),
    note: line.note ?? '',
  };
}

/**
 * Para guardar. Sin "Trabajó hoy", comisión y salario van vacíos aunque el formulario los
 * conserve. Un monto ilegible llega como NaN y el repositorio lo rechaza con su mensaje.
 */
export function toLineInput(form: DayClosingLineForm): DayClosingLineInput {
  return {
    workerId: form.line.worker_id,
    worked: form.worked,
    commissionPaid: form.worked ? amountsFromEntries(form.commission) : {},
    salaryPaid: form.worked ? amountsFromEntries(form.salary) : {},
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

export function amountsText(amounts: CurrencyAmounts, rates: ExchangeRates | null, base: string): string {
  const display = describeAmounts(amounts, rates, base);
  return display.baseTotal ?? display.text;
}

/** Lo que se paga, en sus monedas reales y sin convertir: "$100 CUP + $2 USD". */
export function paidText(amounts: CurrencyAmounts, base: string, separator?: string): string {
  return describeAmounts(amounts, null, base, separator).text;
}

/** Nombre del trabajador y una línea de datos, igual en el formulario y en el detalle. */
export function DayClosingWorkerHeading({ name, meta }: { name: string; meta: string }) {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.name}>{name}</Text>
      <Text style={styles.meta}>{meta}</Text>
    </>
  );
}

/** Un trabajador en el cierre: "Trabajó hoy", comisión, salario del día y nota, en una o varias monedas. */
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
      <DayClosingWorkerHeading name={line.worker_name} meta={meta} />

      <ToggleRow
        label="Trabajó hoy"
        value={form.worked}
        // Al apagarlo, comisión y salario se ocultan sin borrarse: al reactivarlo vuelven.
        onValueChange={(worked) => onChange({ worked })}
      />

      {form.worked ? (
        <>
          {/* Con las comisiones desactivadas solo se registra el salario. */}
          {commissionsEnabled ? (
            <FormGroup>
              <FormLabel label="Comisión" />
              <MoneyAmountsField
                entries={form.commission}
                onChange={(commission) => onChange({ commission })}
                accepted={accepted}
                title="Moneda de la comisión"
              />
              <FormHint text={`Según las reglas: ${paidText(line.commission_calculated, baseCurrency)}`} />
            </FormGroup>
          ) : null}

          <FormGroup>
            <FormLabel label="Salario del día" />
            <MoneyAmountsField
              entries={form.salary}
              onChange={(salary) => onChange({ salary })}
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

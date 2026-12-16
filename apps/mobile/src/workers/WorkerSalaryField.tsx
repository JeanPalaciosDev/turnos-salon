import { useCallback, useState } from 'react';

import { MoneyField } from '../components/MoneyField';
import { FormGroup, FormHint, FormLabel } from '../components/forms';
import type { WorkerModel } from '../database';
import { formatMoneyInput, parseMoneyInput } from '../lib/money';
import type { WorkerDraft } from './workerRepository';

/** Estado del "Salario por día" (cierre del día, R1), como texto mientras se edita. */
export function useWorkerSalaryState() {
  const [amount, setAmount] = useState('');
  // Vacía = la moneda base del negocio.
  const [currency, setCurrency] = useState('');

  const fill = useCallback((worker: WorkerModel) => {
    setAmount(worker.dailySalary !== undefined ? formatMoneyInput(worker.dailySalary) : '');
    setCurrency(worker.salaryCurrency ?? '');
  }, []);

  /** Vacío = sin salario. Un texto ilegible llega como NaN y el repositorio lo rechaza. */
  const toDraft = (baseCurrency: string): WorkerDraft['salary'] =>
    amount.trim() ? { amount: parseMoneyInput(amount), currency: currency || baseCurrency } : null;

  return { amount, setAmount, currency, setCurrency, fill, toDraft };
}

interface WorkerSalaryFieldProps {
  salary: ReturnType<typeof useWorkerSalaryState>;
  baseCurrency: string;
  accepted: string[];
}

/** Salario de referencia por día: prellena la línea del trabajador en el cierre del día. */
export function WorkerSalaryField({ salary, baseCurrency, accepted }: WorkerSalaryFieldProps) {
  return (
    <FormGroup>
      <FormLabel label="Salario por día" optional />
      <MoneyField
        value={salary.amount}
        onChangeText={salary.setAmount}
        currency={salary.currency || baseCurrency}
        onCurrencyChange={salary.setCurrency}
        accepted={accepted}
        title="Moneda del salario"
      />
      <FormHint text="Solo de referencia: se propone en el cierre del día y ahí se puede cambiar." />
    </FormGroup>
  );
}

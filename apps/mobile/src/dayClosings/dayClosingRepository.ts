import { Q } from '@nozbe/watermelondb';
import {
  buildDayClosingDraft,
  canManageDayClosings,
  type CurrencyAmounts,
  type DayClosingDraft,
  type DayClosingLineDraft,
  type ExchangeRates,
  parseExchangeRates,
  type UserProfile,
  normalizeAmounts,
  validateDayClosingLine,
} from '@turnos/core';
import { TABLES } from '@turnos/models';

import { generateUuidV7 } from '../auth/uuid';
import {
  loadLinesAndPayments,
  loadWorkersWithCommission,
  readCommissionsEnabled,
  readExchangeRates,
} from '../commissions/commissionInputs';
import {
  database,
  type AppointmentModel,
  type DayClosingLineModel,
  type DayClosingModel,
} from '../database';
import { ValidationError } from '../lib/errors';
import { requireBusinessBaseCurrency } from '../services/serviceRepository';

/**
 * Cierre del día (spec .kiro/specs/cierre-del-dia, R2–R4). Offline-first: cerrar y editar
 * escriben en la base local y viajan por el sync. Que exista el cierre significa que el día está
 * cerrado. Solo el dueño (canManageDayClosings, revalidado antes de cada escritura).
 */

export class DayClosingValidationError extends ValidationError {
  constructor(messages: string[]) {
    super(messages);
    this.name = 'DayClosingValidationError';
  }
}

/** Lo que el dueño edita en la línea de un trabajador. */
export type DayClosingLineInput = {
  workerId: string;
  worked: boolean;
  /** Comisión que se paga, por moneda (fase 4). */
  commissionPaid: CurrencyAmounts;
  /** Salario del día, por moneda. */
  salaryPaid: CurrencyAmounts;
  note?: string;
};

/** Comisión y salario que propone el dominio con los datos actuales (reglas y salario de referencia). */
type DayClosingSuggestion = Pick<DayClosingLineDraft, 'commission_paid' | 'salary_paid'>;

/**
 * Línea para la pantalla: la propuesta del dominio o la guardada, con la misma forma. `suggested`
 * es la propuesta actual del trabajador: la pantalla la usa al reactivar "Trabajó hoy" en una línea
 * guardada sin trabajar (que tiene comisión y salario vacíos).
 */
export type DayClosingLineView = DayClosingLineDraft & { note?: string; suggested?: DayClosingSuggestion };

function suggestionOf(line: DayClosingLineDraft): DayClosingSuggestion {
  return { commission_paid: line.commission_paid, salary_paid: line.salary_paid };
}

/**
 * Estado de un día para la pantalla. Sin cierre (`closingId` null) es la propuesta armada con los
 * datos actuales; con cierre son los datos guardados y las tasas congeladas del día.
 */
export type DayClosingView = Omit<DayClosingDraft, 'lines'> & {
  closingId: string | null;
  /** Turnos del día sin estado de fin, con su hora, para enlazarlos desde el aviso. */
  pending_appointments: { id: string; startTime: string }[];
  commissions_enabled: boolean;
  lines: DayClosingLineView[];
};

function assertCanManage(profile: UserProfile): void {
  if (!canManageDayClosings(profile)) {
    throw new Error('Solo la cuenta owner puede cerrar el día.');
  }
}

function closingsCollection() {
  return database.get<DayClosingModel>(TABLES.DAY_CLOSINGS);
}

function linesCollection() {
  return database.get<DayClosingLineModel>(TABLES.DAY_CLOSING_LINES);
}

async function findClosing(profile: UserProfile, date: string): Promise<DayClosingModel | null> {
  const found = await closingsCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('closing_date', date),
      Q.where('is_deleted', false)
    )
    .fetch();
  return found[0] ?? null;
}

async function getClosing(profile: UserProfile, closingId: string): Promise<DayClosingModel> {
  const closing = await closingsCollection().find(closingId);
  if (closing.businessId !== profile.business_id || closing.isDeleted) {
    throw new Error('El cierre no existe o no pertenece al negocio actual.');
  }
  return closing;
}

function fetchLines(profile: UserProfile, closingId: string): Promise<DayClosingLineModel[]> {
  return linesCollection()
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('closing_id', closingId),
      Q.where('is_deleted', false)
    )
    .fetch();
}

/** Propuesta de cierre con los datos actuales de la base local (turnos, cobros, reglas, tasas). */
async function currentDraft(
  profile: UserProfile,
  date: string
): Promise<DayClosingDraft & Pick<DayClosingView, 'commissions_enabled' | 'pending_appointments'>> {
  const baseCurrency = await requireBusinessBaseCurrency(profile);
  const [exchangeRates, commissionsEnabled, { workers, configFor }, appointments] = await Promise.all([
    readExchangeRates(profile),
    readCommissionsEnabled(profile),
    loadWorkersWithCommission(profile),
    database
      .get<AppointmentModel>(TABLES.APPOINTMENTS)
      .query(
        Q.where('business_id', profile.business_id),
        Q.where('is_deleted', false),
        Q.where('date', date)
      )
      .fetch(),
  ]);
  const withLines = await loadLinesAndPayments(profile, appointments, exchangeRates, baseCurrency);
  const appointmentsById = new Map(appointments.map((a) => [a.id, a]));

  const draft = buildDayClosingDraft({
    date,
    base_currency: baseCurrency,
    exchange_rates: exchangeRates,
    commissions_enabled: commissionsEnabled,
    workers: workers.map((worker) => ({
      worker_id: worker.id,
      name: worker.name,
      is_active: worker.isActive,
      daily_salary: worker.dailySalary,
      salary_currency: worker.salaryCurrency,
      commission: configFor(worker),
    })),
    appointments: withLines.map((appointment) => ({
      ...appointment,
      date,
      status: appointmentsById.get(appointment.appointment_id)?.status ?? 'cancelled',
    })),
  });
  const pending = new Set(draft.pending_appointment_ids);
  return {
    ...draft,
    commissions_enabled: commissionsEnabled,
    pending_appointments: appointments
      .filter((a) => pending.has(a.id))
      .map((a) => ({ id: a.id, startTime: a.startTime }))
      .sort((a, b) => a.startTime.localeCompare(b.startTime)),
  };
}

/**
 * El día para la pantalla: si está cerrado, lo guardado (con los turnos pendientes actuales, solo
 * informativos); si no, la propuesta con los datos actuales.
 */
export async function loadDayClosing(profile: UserProfile, date: string): Promise<DayClosingView> {
  assertCanManage(profile);
  const draft = await currentDraft(profile, date);
  const closing = await findClosing(profile, date);
  if (!closing) {
    return {
      ...draft,
      closingId: null,
      lines: draft.lines.map((line) => ({ ...line, suggested: suggestionOf(line) })),
    };
  }

  const lines = await fetchLines(profile, closing.id);
  const names = new Map(draft.lines.map((line) => [line.worker_id, line.worker_name]));
  const suggestions = new Map(draft.lines.map((line) => [line.worker_id, suggestionOf(line)]));
  const { workers } = await loadWorkersWithCommission(profile);
  for (const worker of workers) names.set(worker.id, worker.name);

  return {
    ...draft,
    closingId: closing.id,
    base_currency: closing.baseCurrency,
    exchange_rates: parseExchangeRates(closing.exchangeRatesRaw),
    collected: closing.collected,
    collected_by_method: closing.collectedByMethod,
    lines: lines
      .map(
        (line): DayClosingLineView => ({
          worker_id: line.workerId,
          worker_name: names.get(line.workerId) ?? 'Trabajador eliminado',
          worked: line.worked,
          appointments_done: line.appointmentsDone,
          collected: line.collected,
          commission_calculated: line.commissionCalculated,
          commission_paid: line.commissionPaid,
          salary_paid: line.salaryPaid,
          note: line.note,
          suggested: suggestions.get(line.workerId),
        })
      )
      .sort((a, b) => a.worker_name.localeCompare(b.worker_name, 'es')),
  };
}

/** Normaliza y valida las líneas editadas. Sin "Trabajó hoy", comisión y salario quedan vacíos. */
function normalizeInputs(inputs: DayClosingLineInput[]): Map<string, DayClosingLineInput> {
  const errors: string[] = [];
  const byWorker = new Map<string, DayClosingLineInput>();
  for (const input of inputs) {
    errors.push(
      ...validateDayClosingLine({ commission_paid: input.commissionPaid, salary_paid: input.salaryPaid })
    );
    const line: DayClosingLineInput = {
      ...input,
      commissionPaid: input.worked ? normalizeAmounts(input.commissionPaid) : {},
      salaryPaid: input.worked ? normalizeAmounts(input.salaryPaid) : {},
      note: input.note?.trim() ? input.note.trim() : undefined,
    };
    byWorker.set(line.workerId, line);
  }
  if (errors.length > 0) throw new DayClosingValidationError([...new Set(errors)]);
  return byWorker;
}

function assignEditable(line: DayClosingLineModel, input: DayClosingLineInput): void {
  line.worked = input.worked;
  line.commissionPaid = input.commissionPaid;
  line.salaryPaid = input.salaryPaid;
  line.note = input.note;
}

function assignComputed(
  line: DayClosingLineModel,
  draft: { appointments_done: number; collected: CurrencyAmounts; commission_calculated: CurrencyAmounts }
): void {
  line.appointmentsDone = draft.appointments_done;
  line.collected = draft.collected;
  line.commissionCalculated = draft.commission_calculated;
}

function draftAsInput(line: DayClosingLineDraft): DayClosingLineInput {
  return {
    workerId: line.worker_id,
    worked: line.worked,
    // Sin "Trabajó hoy", los montos de la propuesta son solo una sugerencia.
    commissionPaid: line.worked ? line.commission_paid : {},
    salaryPaid: line.worked ? line.salary_paid : {},
  };
}

function prepareLine(
  profile: UserProfile,
  closing: { id: string; date: string },
  draft: DayClosingLineDraft,
  input: DayClosingLineInput
): DayClosingLineModel {
  const id = generateUuidV7();
  return linesCollection().prepareCreate((line) => {
    line._raw.id = id;
    line.businessId = profile.business_id;
    line.closingId = closing.id;
    line.closingDate = closing.date;
    line.workerId = draft.worker_id;
    assignComputed(line, draft);
    assignEditable(line, input);
    line.isDeleted = false;
    line.updatedAt = Date.now();
    line.syncVersion = 0;
  });
}

function serializeRates(rates: ExchangeRates | null, base: string): string {
  return JSON.stringify(rates ?? { base, rates: {} });
}

/**
 * Cierra el día: congela lo cobrado y las tasas actuales y guarda una línea por trabajador, todo
 * en una sola escritura. Se niega si quedan turnos sin estado de fin o si el día ya está cerrado.
 */
export async function closeDay(
  profile: UserProfile,
  date: string,
  inputs: DayClosingLineInput[]
): Promise<DayClosingModel> {
  assertCanManage(profile);
  const byWorker = normalizeInputs(inputs);
  const draft = await currentDraft(profile, date);

  if (draft.pending_appointment_ids.length > 0) {
    throw new DayClosingValidationError([
      'Todos los turnos del día deben estar Finalizados, Ausentes o Cancelados antes de cerrar.',
    ]);
  }
  if (await findClosing(profile, date)) {
    throw new DayClosingValidationError(['Este día ya está cerrado.']);
  }

  const closingId = generateUuidV7();
  const closing = closingsCollection().prepareCreate((record) => {
    record._raw.id = closingId;
    record.businessId = profile.business_id;
    record.closingDate = date;
    record.baseCurrency = draft.base_currency;
    record.exchangeRatesRaw = serializeRates(draft.exchange_rates, draft.base_currency);
    record.collected = draft.collected;
    record.collectedByMethod = draft.collected_by_method;
    record.closedBy = profile.id;
    record.closedAt = Date.now();
    record.isDeleted = false;
    record.updatedAt = Date.now();
    record.syncVersion = 0;
  });
  const lines = draft.lines.map((line) =>
    prepareLine(profile, { id: closingId, date }, line, byWorker.get(line.worker_id) ?? draftAsInput(line))
  );

  await database.write(() => database.batch(closing, ...lines));
  return closing;
}

/**
 * Guarda lo editado en un día cerrado (comisión final, salario, nota, "Trabajó hoy"). No toca lo
 * cobrado, la comisión calculada ni las tasas congeladas.
 */
export async function updateDayClosing(
  profile: UserProfile,
  closingId: string,
  inputs: DayClosingLineInput[]
): Promise<void> {
  assertCanManage(profile);
  const byWorker = normalizeInputs(inputs);
  const closing = await getClosing(profile, closingId);
  const lines = await fetchLines(profile, closing.id);

  const updates = lines.flatMap((line) => {
    const input = byWorker.get(line.workerId);
    if (!input) return [];
    return [
      line.prepareUpdate((record) => {
        assignEditable(record, input);
        record.updatedAt = Date.now();
      }),
    ];
  });
  if (updates.length === 0) return;
  await database.write(() => database.batch(...updates));
}

/**
 * R4.3 "Actualizar con los datos actuales": recalcula lo cobrado y la comisión calculada de un día
 * cerrado (p. ej., se registró un cobro tarde) y agrega a los trabajadores que falten. Conserva lo
 * editado por el dueño y las tasas congeladas. Excepción: quien figuraba sin turnos y sin trabajar, y
 * ahora tiene turnos, pasa a "Trabajó hoy" con su comisión y su salario; si no, lo suyo no contaría.
 */
export async function refreshDayClosingFromCurrent(
  profile: UserProfile,
  closingId: string
): Promise<void> {
  assertCanManage(profile);
  const closing = await getClosing(profile, closingId);
  const [draft, lines] = await Promise.all([
    currentDraft(profile, closing.closingDate),
    fetchLines(profile, closing.id),
  ]);
  const existing = new Map(lines.map((line) => [line.workerId, line]));
  const empty = { appointments_done: 0, collected: {}, commission_calculated: {} };

  const updates = [
    closing.prepareUpdate((record) => {
      record.collected = draft.collected;
      record.collectedByMethod = draft.collected_by_method;
      record.updatedAt = Date.now();
    }),
    ...lines.map((line) =>
      line.prepareUpdate((record) => {
        const fresh = draft.lines.find((d) => d.worker_id === line.workerId);
        if (fresh?.worked && !record.worked && record.appointmentsDone === 0 && fresh.appointments_done > 0) {
          assignEditable(record, { ...draftAsInput(fresh), note: record.note });
        }
        assignComputed(record, fresh ?? empty);
        record.updatedAt = Date.now();
      })
    ),
    ...draft.lines
      .filter((line) => !existing.has(line.worker_id))
      .map((line) => prepareLine(profile, { id: closing.id, date: closing.closingDate }, line, draftAsInput(line))),
  ];
  await database.write(() => database.batch(...updates));
}


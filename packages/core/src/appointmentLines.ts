/**
 * Servicios de un turno con su trabajador, y a cuál tributa cada cobro (00035). Un turno puede
 * tener varios trabajadores: cada servicio (línea) tiene el suyo y cada cobro apunta a una línea.
 * Es la única fuente del reparto para el cierre del día, las comisiones y las estadísticas, así
 * que las tres siempre coinciden.
 */
import { apportionAmount, type CommissionableAppointment } from './commissions';
import {
  addAmounts,
  type CurrencyAmounts,
  sumCollectedByCurrency,
} from './currency';

/** Servicio de un turno (fila activa de appointment_services). */
export type AppointmentLine = {
  line_id: string;
  service_id: string;
  /** Quién lo hace. Sin valor = el trabajador principal del turno. */
  worker_id?: string;
  /** Precio snapshot comparable: reparte los cobros que no dicen qué servicio pagan. */
  price_weight: number;
};

/** Cobro de un turno. */
export type LinePayment = {
  amount: number;
  currency: string;
  is_deleted?: boolean;
  /** Servicio que paga. Sin valor = cobro del turno entero (los anteriores a 00035). */
  line_id?: string;
};

export type AppointmentWithLines = {
  appointment_id: string;
  /** Trabajador principal: el de los servicios que no indican otro. */
  worker_id?: string;
  lines: AppointmentLine[];
  payments: LinePayment[];
};

/**
 * Lo cobrado de cada línea, en el mismo orden. Un cobro con `line_id` suma entero a su servicio.
 * Los que no lo tienen (o apuntan a un servicio que ya no está) se reparten entre todas las líneas
 * según su precio. La suma de las líneas es siempre exactamente lo cobrado del turno.
 */
export function allocateCollected(lines: AppointmentLine[], payments: LinePayment[]): CurrencyAmounts[] {
  const isKnown = (payment: LinePayment) => lines.some((line) => line.line_id === payment.line_id);
  const shared = sumCollectedByCurrency(payments.filter((payment) => !isKnown(payment)));
  const shares = Object.entries(shared).map(([currency, amount]) => ({
    currency,
    parts: apportionAmount(
      amount,
      lines.map((line) => line.price_weight)
    ),
  }));
  return lines.map((line, index) =>
    shares.reduce<CurrencyAmounts>(
      (sum, { currency, parts }) => addAmounts(sum, { [currency]: parts[index] ?? 0 }),
      sumCollectedByCurrency(payments.filter((payment) => payment.line_id === line.line_id))
    )
  );
}

function workerOf(appointment: Pick<AppointmentWithLines, 'worker_id'>, line: AppointmentLine) {
  return line.worker_id ?? appointment.worker_id;
}

/** Trabajadores que participan en el turno, sin repetir. */
export function appointmentWorkers(
  appointment: Pick<AppointmentWithLines, 'worker_id' | 'lines'>
): string[] {
  const ids =
    appointment.lines.length > 0
      ? appointment.lines.map((line) => workerOf(appointment, line))
      : [appointment.worker_id];
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

/**
 * Parte de un turno que le corresponde a cada trabajador: sus servicios y lo cobrado de ellos.
 * Un turno sin líneas suma entero a su trabajador. Lo que no tiene trabajador no suma a nadie.
 */
export function splitByWorker(
  appointment: AppointmentWithLines
): { worker_id: string; share: CommissionableAppointment }[] {
  const { appointment_id, lines, payments } = appointment;
  const collected = allocateCollected(lines, payments);
  return appointmentWorkers(appointment).map((worker_id) => {
    const services = lines.flatMap((line, index) =>
      workerOf(appointment, line) === worker_id
        ? [{ service_id: line.service_id, collected: collected[index] ?? {} }]
        : []
    );
    return {
      worker_id,
      share: {
        appointment_id,
        collected:
          lines.length > 0
            ? services.reduce<CurrencyAmounts>((sum, service) => addAmounts(sum, service.collected), {})
            : sumCollectedByCurrency(payments),
        services,
      },
    };
  });
}

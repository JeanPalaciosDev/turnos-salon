import { formatIsoDateLong } from '../lib/clock';

interface ReminderInput {
  clientName: string;
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:mm" o "HH:mm:ss" */
  startTime: string;
  serviceNames: string[];
  businessName?: string;
}

/**
 * Texto del recordatorio de turno que el salón le manda al cliente por WhatsApp. La app no
 * envía mensajes sola: arma el texto y el dueño lo manda desde su teléfono.
 */
export function appointmentReminderMessage({
  clientName,
  date,
  startTime,
  serviceNames,
  businessName,
}: ReminderInput): string {
  const day = formatIsoDateLong(date);
  const when = `el ${day.charAt(0).toLowerCase()}${day.slice(1)} a las ${startTime.slice(0, 5)}`;
  const what = serviceNames.length > 0 ? ` de ${serviceNames.join(', ')}` : '';
  const where = businessName ? ` en ${businessName}` : '';
  return (
    `Hola, ${clientName}. Te recordamos tu turno${what} ${when}${where}. ` +
    'Si no puedes asistir, avísanos por aquí. ¡Te esperamos!'
  );
}

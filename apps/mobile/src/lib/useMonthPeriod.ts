import { useMemo, useState } from 'react';
import { DateTime } from 'luxon';

import { todayIso } from './clock';

function monthTitle(month: DateTime): string {
  const raw = month.setLocale('es').toFormat('LLLL yyyy');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Mes elegido con las flechas (0 = el actual, en la zona del negocio): fechas ISO de inicio y fin,
 * título ("Diciembre 2026") y el mes anterior, para comparar. Lo usan "Mis días" y Estadísticas.
 */
export function useMonthPeriod(timeZone?: string) {
  const [offset, setOffset] = useState(0);
  const today = todayIso(timeZone);

  return useMemo(() => {
    const month = DateTime.fromISO(today).startOf('month').plus({ months: offset });
    const previous = month.minus({ months: 1 });
    return {
      today,
      offset,
      setOffset,
      title: monthTitle(month),
      previousTitle: monthTitle(previous),
      period: { start: month.toISODate() ?? '', end: month.endOf('month').toISODate() ?? '' },
      previous: { start: previous.toISODate() ?? '', end: previous.endOf('month').toISODate() ?? '' },
    };
  }, [today, offset]);
}

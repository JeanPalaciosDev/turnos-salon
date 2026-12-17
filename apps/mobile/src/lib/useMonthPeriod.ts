import { useMemo, useState } from 'react';
import { DateTime } from 'luxon';

import { todayIso } from './clock';

function monthTitle(month: DateTime): string {
  const raw = month.setLocale('es').toFormat('LLLL yyyy');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Año y mes (0 = enero), la forma del selector de mes. */
const yearMonthOf = (date: DateTime) => ({ year: date.year, month: date.month - 1 });

/**
 * Mes elegido con las flechas o el selector de mes (offset 0 = el actual, en la zona del negocio):
 * fechas ISO de inicio y fin, título ("Diciembre 2026") y el mes anterior, para comparar. Lo usan
 * "Mis días" y Estadísticas.
 */
export function useMonthPeriod(timeZone?: string) {
  const [offset, setOffset] = useState(0);
  const today = todayIso(timeZone);

  return useMemo(() => {
    const currentMonth = DateTime.fromISO(today).startOf('month');
    const month = currentMonth.plus({ months: offset });
    const previous = month.minus({ months: 1 });
    return {
      today,
      offset,
      setOffset,
      selected: yearMonthOf(month),
      current: yearMonthOf(currentMonth),
      /** Salta a un mes elegido en el selector. */
      goTo: ({ year, month: m }: { year: number; month: number }) =>
        setOffset((year - currentMonth.year) * 12 + (m - (currentMonth.month - 1))),
      title: monthTitle(month),
      previousTitle: monthTitle(previous),
      period: { start: month.toISODate() ?? '', end: month.endOf('month').toISODate() ?? '' },
      previous: { start: previous.toISODate() ?? '', end: previous.endOf('month').toISODate() ?? '' },
    };
  }, [today, offset]);
}

export type MonthPeriod = ReturnType<typeof useMonthPeriod>;

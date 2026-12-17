import { useState } from 'react';

import type { MonthPeriod } from '../../lib/useMonthPeriod';
import { ModalPanel, MonthPicker } from '../modals';
import { WeekNav } from './WeekNav';

/**
 * Navegación por mes: flechas para el mes anterior y el siguiente, y el botón calendario abre el
 * selector de mes, igual que en la agenda abre el de día. Lo usan "Mis días" y Estadísticas.
 */
export function MonthNav({ month }: { month: MonthPeriod }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <WeekNav
        title={month.title}
        onPrev={() => month.setOffset((o) => o - 1)}
        onNext={() => month.setOffset((o) => o + 1)}
        onCalendar={() => setOpen(true)}
        unit="mes"
      />
      <ModalPanel visible={open} onClose={() => setOpen(false)} placement="center">
        <MonthPicker
          selected={month.selected}
          current={month.current}
          onCancel={() => setOpen(false)}
          onConfirm={(value) => {
            month.goTo(value);
            setOpen(false);
          }}
        />
      </ModalPanel>
    </>
  );
}

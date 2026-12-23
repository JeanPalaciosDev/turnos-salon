import { describe, expect, it } from 'vitest';

import {
  allocateCollected,
  type AppointmentLine,
  appointmentWorkers,
  splitByWorker,
} from './appointmentLines';

const LINES: AppointmentLine[] = [
  { line_id: 'l1', service_id: 'corte', price_weight: 2000 },
  { line_id: 'l2', service_id: 'color', worker_id: 'julian', price_weight: 4500 },
  { line_id: 'l3', service_id: 'manicura', worker_id: 'marta', price_weight: 1500 },
];

describe('allocateCollected', () => {
  it('cada cobro suma entero al servicio que paga, en su moneda', () => {
    expect(
      allocateCollected(LINES, [
        { amount: 2000, currency: 'ARS', line_id: 'l1' },
        { amount: 1000, currency: 'ARS', line_id: 'l2' },
        { amount: 5, currency: 'usd', line_id: 'l2' },
        { amount: 9999, currency: 'ARS', line_id: 'l3', is_deleted: true },
      ])
    ).toEqual([{ ARS: 2000 }, { ARS: 1000, USD: 5 }, {}]);
  });

  it('un cobro sin servicio, o de uno que ya no está, se reparte por precio sin perder unidades', () => {
    const allocated = allocateCollected(LINES, [
      { amount: 8000, currency: 'ARS' },
      { amount: 1, currency: 'ARS', line_id: 'quitado' },
    ]);
    expect(allocated.map((a) => a.ARS)).toEqual([2000, 4501, 1500]);
  });
});

describe('splitByWorker', () => {
  it('lo de todos los trabajadores suma exactamente lo cobrado', () => {
    const shares = splitByWorker({
      appointment_id: 'a1',
      worker_id: 'carla',
      lines: LINES,
      payments: [{ amount: 777, currency: 'ARS' }, { amount: 4500, currency: 'ARS', line_id: 'l2' }],
    });
    expect(shares.map((s) => s.worker_id)).toEqual(['carla', 'julian', 'marta']);
    expect(shares.reduce((sum, s) => sum + (s.share.collected.ARS ?? 0), 0)).toBe(5277);
    expect(shares[1]?.share.services.map((s) => s.service_id)).toEqual(['color']);
  });

  it('sin líneas suma al trabajador del turno; sin trabajador, a nadie', () => {
    const payments = [{ amount: 100, currency: 'ARS' }];
    expect(splitByWorker({ appointment_id: 'a1', worker_id: 'carla', lines: [], payments })).toEqual([
      { worker_id: 'carla', share: { appointment_id: 'a1', collected: { ARS: 100 }, services: [] } },
    ]);
    expect(splitByWorker({ appointment_id: 'a1', lines: [], payments })).toEqual([]);
    expect(appointmentWorkers({ lines: LINES.slice(0, 1) })).toEqual([]);
  });
});

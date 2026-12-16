import { describe, it, expect } from 'vitest';
import type { AppointmentStatus } from './types';
import { findNextFreeStart, hasTimeOverlap, occupiesSlot, validateNoOverlap } from './validators';

describe('hasTimeOverlap', () => {
  it('detecta solapamiento parcial (incoming empieza dentro de existing)', () => {
    expect(
      hasTimeOverlap({ start_time: '10:00', end_time: '11:00' }, { start_time: '10:30', end_time: '11:30' })
    ).toBe(true);
  });

  it('detecta solapamiento cuando incoming contiene a existing', () => {
    expect(
      hasTimeOverlap({ start_time: '10:00', end_time: '11:00' }, { start_time: '09:30', end_time: '11:30' })
    ).toBe(true);
  });

  it('detecta solapamiento cuando existing contiene a incoming', () => {
    expect(
      hasTimeOverlap({ start_time: '10:00', end_time: '12:00' }, { start_time: '10:30', end_time: '11:00' })
    ).toBe(true);
  });

  it('no detecta solapamiento cuando incoming empieza justo al terminar existing (adyacente)', () => {
    expect(
      hasTimeOverlap({ start_time: '10:00', end_time: '11:00' }, { start_time: '11:00', end_time: '12:00' })
    ).toBe(false);
  });

  it('no detecta solapamiento cuando incoming termina justo al empezar existing (adyacente)', () => {
    expect(
      hasTimeOverlap({ start_time: '11:00', end_time: '12:00' }, { start_time: '10:00', end_time: '11:00' })
    ).toBe(false);
  });

  it('no detecta solapamiento cuando están completamente separados', () => {
    expect(
      hasTimeOverlap({ start_time: '09:00', end_time: '10:00' }, { start_time: '14:00', end_time: '15:00' })
    ).toBe(false);
  });

  it('detecta solapamiento cuando comparten exactamente el mismo intervalo', () => {
    expect(
      hasTimeOverlap({ start_time: '10:00', end_time: '11:00' }, { start_time: '10:00', end_time: '11:00' })
    ).toBe(true);
  });
});

describe('validateNoOverlap', () => {
  const base = [
    { id: 'a', start_time: '09:00', end_time: '10:00', status: 'created' as const },
    { id: 'b', start_time: '11:00', end_time: '12:00', status: 'created' as const },
  ];

  it('retorna vacío cuando no hay conflictos', () => {
    expect(validateNoOverlap(base, { start_time: '10:00', end_time: '11:00' })).toEqual([]);
  });

  it('retorna el appointment en conflicto', () => {
    const result = validateNoOverlap(base, { start_time: '09:30', end_time: '10:30' });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('a');
  });

  it('ignora appointments cancelados', () => {
    const withCancelled = [
      ...base,
      { id: 'c', start_time: '13:00', end_time: '14:00', status: 'cancelled' as const },
    ];
    expect(validateNoOverlap(withCancelled, { start_time: '13:00', end_time: '14:00' })).toEqual([]);
  });

  // F6 (decisión 2026-12-15): Finalizado y Ausente liberan el horario, igual que Cancelado.
  it('ignora appointments finalizados y ausentes', () => {
    const freed = [
      { id: 'd', start_time: '13:00', end_time: '14:00', status: 'done' as const },
      { id: 'e', start_time: '13:00', end_time: '14:00', status: 'no_show' as const },
    ];
    expect(validateNoOverlap(freed, { start_time: '13:00', end_time: '14:00' })).toEqual([]);
  });

  it('pendiente y en curso siguen ocupando el horario', () => {
    const busy = [
      { id: 'p', start_time: '13:00', end_time: '14:00', status: 'pending' as const },
      { id: 'q', start_time: '13:30', end_time: '14:30', status: 'in_progress' as const },
    ];
    const result = validateNoOverlap(busy, { start_time: '13:15', end_time: '13:45' });
    expect(result.map((r) => r.id).sort()).toEqual(['p', 'q']);
  });

  it('excluye el appointment indicado por excludeId (edición del propio turno)', () => {
    expect(
      validateNoOverlap(base, { start_time: '09:00', end_time: '10:00' }, 'a')
    ).toEqual([]);
  });

  it('detecta múltiples conflictos', () => {
    const packed = [
      { id: 'x', start_time: '10:00', end_time: '11:00', status: 'created' as const },
      { id: 'y', start_time: '10:45', end_time: '11:45', status: 'pending' as const },
    ];
    const result = validateNoOverlap(packed, { start_time: '10:30', end_time: '11:15' });
    expect(result.map((r) => r.id).sort()).toEqual(['x', 'y']);
  });
});

describe('occupiesSlot', () => {
  it('solo los estados abiertos ocupan horario', () => {
    expect(occupiesSlot('created')).toBe(true);
    expect(occupiesSlot('pending')).toBe(true);
    expect(occupiesSlot('in_progress')).toBe(true);
    expect(occupiesSlot('done')).toBe(false);
    expect(occupiesSlot('no_show')).toBe(false);
    expect(occupiesSlot('cancelled')).toBe(false);
  });
});

describe('findNextFreeStart', () => {
  const appt = (id: string, start: string, end: string, status: AppointmentStatus = 'created') => ({
    id,
    start_time: start,
    end_time: end,
    status,
  });

  it('devuelve el mismo inicio si no hay choque', () => {
    expect(findNextFreeStart([appt('a', '10:00', '11:00')], { start_time: '11:00', end_time: '11:30' })).toBe(
      '11:00'
    );
  });

  it('sugiere el final del turno que choca', () => {
    expect(findNextFreeStart([appt('a', '18:00', '18:10')], { start_time: '18:05', end_time: '18:15' })).toBe(
      '18:10'
    );
  });

  it('salta varios turnos seguidos hasta el primer hueco donde cabe la duración', () => {
    const day = [appt('a', '10:00', '10:30'), appt('b', '10:30', '11:00'), appt('c', '11:20', '12:00')];
    // 30 min desde las 10:15: 11:00–11:30 choca con c; el primer hueco es 12:00.
    expect(findNextFreeStart(day, { start_time: '10:15', end_time: '10:45' })).toBe('12:00');
  });

  it('ignora los turnos que liberan el horario y el propio turno al editar', () => {
    const day = [appt('a', '10:00', '11:00', 'done'), appt('self', '10:00', '11:00')];
    expect(findNextFreeStart(day, { start_time: '10:00', end_time: '11:00' }, 'self')).toBe('10:00');
  });

  it('devuelve undefined si no cabe antes de la medianoche', () => {
    expect(findNextFreeStart([appt('a', '22:00', '23:50')], { start_time: '22:30', end_time: '23:30' })).toBe(
      undefined
    );
  });
});

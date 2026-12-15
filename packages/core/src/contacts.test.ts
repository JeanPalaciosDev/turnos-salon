import { describe, it, expect } from 'vitest';
import { buildContactChoices, hasCountryCode } from './contacts';

// F12 (checklist de dispositivo §6): el mismo contacto aparecía dos veces en el selector y
// solo se ofrecía el primer teléfono de cada contacto.
describe('buildContactChoices', () => {
  it('quita el duplicado exacto del mismo contacto (p. ej. cuenta Google + SIM)', () => {
    const choices = buildContactChoices([
      { id: '1', name: 'Ana Pérez', phoneNumbers: [{ number: '58979617' }] },
      { id: '2', name: 'Ana Pérez', phoneNumbers: [{ number: '5897 9617' }] },
    ]);
    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({ name: 'Ana Pérez', phone: '58979617' });
  });

  it('entre duplicados prefiere el número con código de país', () => {
    const choices = buildContactChoices([
      { id: '1', name: 'ana pérez', phoneNumbers: [{ number: '58979617' }] },
      { id: '2', name: 'Ana Pérez', phoneNumbers: [{ number: '+53 5897 9617' }] },
    ]);
    expect(choices).toHaveLength(1);
    expect(choices[0].phone).toBe('+53 5897 9617');
  });

  it('ofrece cada teléfono distinto de un contacto, no solo el primero', () => {
    const choices = buildContactChoices([
      { id: '1', name: 'Luis', phoneNumbers: [{ number: '51154139' }, { number: '72001122' }] },
    ]);
    expect(choices.map((c) => c.phone)).toEqual(['51154139', '72001122']);
  });

  it('no junta personas distintas con el mismo número ni números distintos de la misma persona', () => {
    const choices = buildContactChoices([
      { id: '1', name: 'Luis', phoneNumbers: [{ number: '51154139' }] },
      { id: '2', name: 'Marta', phoneNumbers: [{ number: '51154139' }] },
      { id: '3', name: 'Luis', phoneNumbers: [{ number: '51154140' }] },
    ]);
    expect(choices).toHaveLength(3);
  });

  it('descarta contactos sin nombre o sin teléfono y ordena por nombre', () => {
    const choices = buildContactChoices([
      { id: '1', name: 'Zoe', phoneNumbers: [{ number: '111222333' }] },
      { id: '2', name: '', phoneNumbers: [{ number: '999888777' }] },
      { id: '3', name: 'Álvaro', phoneNumbers: [] },
      { id: '4', name: 'Álvaro', phoneNumbers: [{ number: '444555666' }] },
      { id: '5', name: 'Bruno' },
    ]);
    expect(choices.map((c) => c.name)).toEqual(['Álvaro', 'Zoe']);
  });

  it('cada opción tiene un valor único', () => {
    const choices = buildContactChoices([
      { id: '1', name: 'Luis', phoneNumbers: [{ number: '51154139' }, { number: '72001122' }] },
      { name: 'Luis', phoneNumbers: [{ number: '+53 7200 1122' }] },
    ]);
    const values = choices.map((c) => c.value);
    expect(new Set(values).size).toBe(values.length);
  });
});

describe('hasCountryCode', () => {
  it('es true solo si el número empieza con +', () => {
    expect(hasCountryCode('+53 5897 9617')).toBe(true);
    expect(hasCountryCode(' +5358979617')).toBe(true);
    expect(hasCountryCode('58979617')).toBe(false);
    expect(hasCountryCode('')).toBe(false);
  });
});

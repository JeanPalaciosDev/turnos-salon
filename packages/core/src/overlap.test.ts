import { describe, expect, it } from 'vitest';
import { occupiesSlot } from './validators';

// Sin control de solapamiento desde 00034: aquí solo queda qué estados siguen por atender.
describe('occupiesSlot', () => {
  it('solo los estados abiertos siguen por atender', () => {
    expect(occupiesSlot('created')).toBe(true);
    expect(occupiesSlot('pending')).toBe(true);
    expect(occupiesSlot('in_progress')).toBe(true);
    expect(occupiesSlot('done')).toBe(false);
    expect(occupiesSlot('no_show')).toBe(false);
    expect(occupiesSlot('cancelled')).toBe(false);
  });
});

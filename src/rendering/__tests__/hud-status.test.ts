import { describe, expect, it } from 'vitest';
import { caughtLine } from '../HUD';

describe('HUD status line', () => {
  it('WILDTRAILS-T9 the catch count names this visit', () => {
    expect(caughtLine(0)).toBe('Caught this visit: 0');
    expect(caughtLine(3)).toBe('Caught this visit: 3');
  });
});

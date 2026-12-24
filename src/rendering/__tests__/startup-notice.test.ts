// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { orStartupNotice } from '../startupNotice';

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('orStartupNotice', () => {
  it('WILDTRAILS-T5 a failed start shows the notice and throws the same error', () => {
    const parent = document.createElement('div');
    parent.appendChild(document.createElement('canvas'));
    document.body.appendChild(parent);
    const boom = new Error('WebGL context could not be created');
    expect(() =>
      orStartupNotice(parent, () => {
        throw boom;
      }),
    ).toThrow(boom);
    expect(parent.children).toHaveLength(1);
    const alert = parent.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('Wild Trails needs WebGL to draw.');
    expect(alert.textContent).toContain('hardware acceleration');
    expect(parent.querySelector('canvas')).toBeNull();
  });

  it('WILDTRAILS-T5 a good start returns its value and adds nothing', () => {
    const parent = document.createElement('div');
    const child = document.createElement('canvas');
    parent.appendChild(child);
    const value = { ok: true };
    expect(orStartupNotice(parent, () => value)).toBe(value);
    expect(parent.children).toHaveLength(1);
    expect(parent.firstChild).toBe(child);
    expect(parent.querySelector('[role="alert"]')).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { vibrate } from '../../input/haptics';
import { CATCH, CATCH_NET, HAPTICS, SPECIES } from '../../utils/constants';
import { netPose, type NetPose } from '../CatchNet';
import { findCardHtml } from '../FindCard';

const pose = (phase: 'shaking' | 'resolving', share: number, caught = true, shakeIndex = 0): NetPose =>
  netPose({ phase, shakeIndex, caught, beatTimer: (phase === 'shaking' ? CATCH.shakeBeatSec : CATCH.resolveBeatSec) * (1 - share) }, { y: 0, tilt: 0, scale: 1, sparks: 0 });

describe('The net over a try', () => {
  it('falls once, at the start, and then rocks on the ground', () => {
    expect(pose('shaking', 0).y).toBe(CATCH_NET.dropHeight);
    expect(pose('shaking', CATCH_NET.dropShare).y).toBeCloseTo(0);
    expect(pose('shaking', 0, true, 1).y).toBe(0);
    expect(Math.abs(pose('shaking', 0.25, true, 1).tilt)).toBeGreaterThan(0);
  });

  it('gives nothing away while the animal struggles', () => {
    expect(pose('shaking', 0.7, true, 1)).toEqual(pose('shaking', 0.7, false, 1));
  });

  it('closes with sparks on a catch, and tips over without them on a miss', () => {
    expect(pose('resolving', 1, true)).toMatchObject({ scale: 0, sparks: 1 });
    expect(pose('resolving', 0.5, false)).toMatchObject({ sparks: 0 });
    expect(pose('resolving', 0.5, false).tilt).toBeGreaterThan(CATCH_NET.rockRad);
  });
});

describe('The card for a new animal', () => {
  it('names the animal, tells its fact and counts the journal', () => {
    const html = findCardHtml('hedgehog', null, 3, 60);
    expect(html).toContain('New in your journal: 3 of 60');
    expect(html).toContain(SPECIES.hedgehog.displayName);
    expect(html).toContain(SPECIES.hedgehog.profile);
  });
});

describe('Vibration', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a catch differs from a miss, and the mute button stops both', () => {
    const buzz = vi.fn();
    vi.stubGlobal('navigator', { vibrate: buzz });
    vibrate('caught', false);
    vibrate('escaped', false);
    expect(buzz.mock.calls).toEqual([[[...HAPTICS.caught]], [[...HAPTICS.escaped]]]);
    vibrate('caught', true);
    expect(buzz).toHaveBeenCalledTimes(2);
  });

  it('a device without it is left alone', () => {
    vi.stubGlobal('navigator', {});
    expect(() => vibrate('caught', false)).not.toThrow();
  });
});

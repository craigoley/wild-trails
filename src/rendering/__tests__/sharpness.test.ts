import { describe, expect, it } from 'vitest';
import { Sharpness, sharpnessFrame } from '../sharpness';
import { SHARPNESS } from '../../utils/constants';

/** Feed `sec` seconds of frames of one length; returns the last share. */
const play = (s: Sharpness, frameSec: number, sec: number): number => {
  let share = 1;
  for (let t = 0; t < sec; t += frameSec) share = s.tick(frameSec);
  return share;
};

describe('Sharpness', () => {
  it('WILDTRAILS-T14 slow frames lower the sharpness step by step', () => {
    const s = new Sharpness();
    expect(s.tick(0.03)).toBe(1); // nothing is lowered before a window is over
    const seen: number[] = [];
    for (let i = 0; i < SHARPNESS.steps.length + 2; i++) {
      seen.push(play(s, 0.03, SHARPNESS.windowSec + 0.1));
    }
    expect(seen.slice(0, 3)).toEqual([0.8, 0.65, 0.5]);
    expect(seen.slice(3).every((v) => v === 0.5)).toBe(true); // the softest step is the floor
    // It never goes up again, even when the frames turn fast.
    expect(play(s, 1 / 60, 20)).toBe(0.5);

    // The real frame order of src/main.ts, through sharpnessFrame (the call main's frame() makes): the J key or
    // the Journal button sets intent.journalToggle, the panel transitions apply it, and only then is the panel
    // guard read. Bring a slow device to the last frame before its window would step down…
    const intent = { journalToggle: false };
    let journalOpen = false;
    const applyPanelTransitions = (): void => {
      if (intent.journalToggle) {
        intent.journalToggle = false;
        journalOpen = !journalOpen;
      }
    };
    const anyPanelOpen = (): boolean => journalOpen;
    const live = new Sharpness();
    const twin = new Sharpness(); // fed the same frames, one ahead: it shows the frame that WOULD step down
    let guard = 0;
    while (twin.tick(0.03) === 1) {
      expect(sharpnessFrame(live, 0.03, false, applyPanelTransitions, anyPanelOpen)).toBe(1);
      expect(++guard).toBeLessThan(10_000);
    }
    expect(twin.share).toBe(0.8); // without the guard, the very next slow frame lowers the share
    // …then open the Journal and advance one slow frame: the share on that frame is not lowered.
    intent.journalToggle = true;
    expect(sharpnessFrame(live, 0.03, false, applyPanelTransitions, anyPanelOpen)).toBe(1);
    expect(journalOpen).toBe(true);
    expect(live.share).toBe(1);
    // While the panel stays open, slow frames are not play and lower nothing.
    for (let i = 0; i < 1000; i++) {
      expect(sharpnessFrame(live, 0.03, false, applyPanelTransitions, anyPanelOpen)).toBe(1);
    }
    // ?freeze=1 never ticks either, panel or not.
    const frozen = new Sharpness();
    for (let i = 0; i < 1000; i++) expect(sharpnessFrame(frozen, 0.03, true, () => undefined, () => false)).toBe(1);
    // Close the Journal: slow play lowers the share again, one step at a time.
    intent.journalToggle = true;
    const steps: number[] = [];
    for (let i = 0; i < 2000 && steps.length < 3; i++) {
      const before = live.share;
      const after = sharpnessFrame(live, 0.03, false, applyPanelTransitions, anyPanelOpen);
      if (after !== before) steps.push(after);
    }
    expect(journalOpen).toBe(false);
    expect(steps).toEqual([0.8, 0.65, 0.5]);
  });

  it('WILDTRAILS-T14 a pause does not lower the sharpness', () => {
    const s = new Sharpness();
    // Smooth frames, broken by long pauses (a hidden tab); the pauses are left out.
    for (let i = 0; i < 600; i++) {
      s.tick(1 / 60);
      if (i % 30 === 0) expect(s.tick(5)).toBe(1);
    }
    // Only pauses: no window ever fills.
    const t = new Sharpness();
    for (let i = 0; i < 100; i++) expect(t.tick(SHARPNESS.ignoreSec + 0.01)).toBe(1);
  });

  it('WILDTRAILS-T14 a window ends on four seconds of frames, not on a frame count', () => {
    // 240 Hz, then a 30 fps stretch, then 240 Hz: each four-second window is judged on its own time.
    const s = new Sharpness();
    expect(play(s, 1 / 240, 4)).toBe(1);
    expect(play(s, 1 / 30, 2.2)).toBe(1); // a short slow stretch inside a window of fast frames
    expect(play(s, 1 / 240, 20)).toBe(1);
    // A rate beyond the buffer stays bounded and smooth.
    const t = new Sharpness();
    expect(play(t, 1 / 2000, 12)).toBe(1);
    // A slow window is still caught.
    expect(play(new Sharpness(), 0.03, 4.1)).toBe(0.8);
  });

  it('WILDTRAILS-T14 a smooth device stays at full sharpness', () => {
    const s = new Sharpness();
    expect(play(s, 1 / 60, 120)).toBe(1);
    // A few hitches do not move the median.
    for (let i = 0; i < 2000; i++) expect(s.tick(i % 20 === 0 ? 0.1 : 1 / 60)).toBe(1);
  });
});

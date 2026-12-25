/**
 * How sharp to draw. PURE: no three, no DOM. A device that cannot keep up steps down through
 * SHARPNESS.steps, one step per slow window, and never steps back up in the same visit (so it cannot
 * swing to and fro). A device that holds its frames stays at full sharpness.
 */

import { SHARPNESS } from '../utils/constants';

export class Sharpness {
  /** One buffer of a fixed size, reused by every window. */
  private readonly frames = new Float64Array(SHARPNESS.maxFrames);
  private count = 0;
  private elapsed = 0;
  private step = 0;

  /** Take the real time of one frame (seconds). Returns the share of full sharpness to draw at. */
  tick(frameSec: number): number {
    if (this.step < SHARPNESS.steps.length - 1 && frameSec > 0 && frameSec <= SHARPNESS.ignoreSec) {
      // The window ends on eligible TIME only, never on a frame count. The buffer is a ring: a rate so high
      // that a window outgrows it overwrites the oldest frames, so storage stays fixed.
      this.frames[this.count % this.frames.length] = frameSec;
      this.count++;
      this.elapsed += frameSec;
      if (this.elapsed >= SHARPNESS.windowSec) {
        if (this.median(Math.min(this.count, this.frames.length)) > SHARPNESS.slowSec) this.step++;
        this.count = 0;
        this.elapsed = 0;
      }
    }
    return SHARPNESS.steps[this.step];
  }

  /** The share of full sharpness drawn at now, without taking a frame. */
  get share(): number {
    return SHARPNESS.steps[this.step];
  }

  private median(n: number): number {
    const sorted = this.frames.subarray(0, n).sort();
    const mid = n >> 1;
    return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
}

/**
 * One frame of the sharpness loop, in the order src/main.ts runs it. The frame's panel transitions (J or the
 * Journal button, M, R, the bait panel, the shop walk-in) run FIRST, and the panel guard is read only AFTER
 * them, so the frame that opens a panel never ticks. Returns the share to draw at; while a panel is open or
 * under ?freeze=1 that is the current share, never a lowered one.
 */
export function sharpnessFrame(
  sharpness: Sharpness,
  realDt: number,
  frozen: boolean,
  applyPanelTransitions: () => void,
  anyPanelOpen: () => boolean,
): number {
  applyPanelTransitions();
  if (frozen || anyPanelOpen()) return sharpness.share;
  return sharpness.tick(realDt);
}

/** The light over the world: a share of full daylight for red, green and blue, by the time of day. */

import type { GameState } from '../game/GameState';
import { DAYLIGHT, DAYLIGHT_EASE, TIME } from '../utils/constants';
import { lerp } from '../utils/math';

export interface Light {
  r: number;
  g: number;
  b: number;
}

/** PURE. Write the light at `timeSec` into `out`. It moves evenly between the moments in DAYLIGHT, also over midnight. */
export function daylightAt(timeSec: number, out: Light): Light {
  const period = TIME.cyclePeriodSec;
  const at = (((timeSec % period) + period) % period) / period;
  let i = DAYLIGHT.length - 1;
  while (DAYLIGHT[i].at > at) i--;
  const from = DAYLIGHT[i];
  const last = i === DAYLIGHT.length - 1;
  const to = DAYLIGHT[last ? 0 : i + 1];
  const t = (at - from.at) / ((last ? 1 : to.at) - from.at);
  out.r = lerp(from.r, to.r, t);
  out.g = lerp(from.g, to.g, t);
  out.b = lerp(from.b, to.b, t);
  return out;
}

/** The light where the player is. No sun reaches the cave, so its own even light takes over there, and not in one jump. */
export class Daylight {
  readonly light: Light = { r: 1, g: 1, b: 1 };
  private readonly outside: Light = { r: 1, g: 1, b: 1 };
  private indoors = 0;

  update(state: Pick<GameState, 'timeSec' | 'currentBiome'>, dt: number, frozen: boolean): Light {
    const target = state.currentBiome === 'cave' ? 1 : 0;
    this.indoors = frozen ? target : lerp(this.indoors, target, 1 - Math.exp(-DAYLIGHT_EASE * dt));
    daylightAt(state.timeSec, this.outside);
    this.light.r = lerp(this.outside.r, 1, this.indoors);
    this.light.g = lerp(this.outside.g, 1, this.indoors);
    this.light.b = lerp(this.outside.b, 1, this.indoors);
    return this.light;
  }
}

/**
 * Footprints. In the snow and on soft ground the player and the animals leave a trail that lasts a few seconds, so a trail
 * that crosses the screen leads to an animal. A fixed pool: the oldest print makes room for a new one, and nothing is
 * allocated while the game runs. It reads the game and never changes it.
 */

import { CircleGeometry, type Scene } from 'three';
import type { GameState } from '../game/GameState';
import { GROUND_ORDER, PRINTS, SNOW_BIOMES, SPAWN, type BiomeId, type Season } from '../utils/constants';
import { clamp } from '../utils/math';
import { FlatCopies, groundLayer } from './groundLayers';

type Gait = { step: number; side: number; width: number; length: number };

/** Does this ground take a print? */
export function takesPrints(biome: BiomeId, season: Season): boolean {
  return PRINTS.soft.includes(biome) || (season === 'winter' && SNOW_BIOMES[biome] === true);
}

/** The size of a print at an age: whole, then shrinking to nothing at the end of its life. */
export function printScale(ageSec: number): number {
  return clamp((PRINTS.lifeSec - ageSec) / PRINTS.fadeSec, 0, 1);
}

/** Someone who walks: where the last print was made, and with which foot. */
interface Walker {
  x: number;
  y: number;
  left: boolean;
  here: boolean;
}

export class TrackPrints {
  private readonly copies: FlatCopies;
  private readonly prints = Array.from({ length: PRINTS.max }, () => ({ x: 0, z: 0, turn: 0, gait: PRINTS.animal as Gait, bornSec: -Infinity }));
  /** The animals by their place in the pool, then the player. */
  private readonly walkers: Walker[] = Array.from({ length: SPAWN.maxAnimals + 1 }, () => ({ x: 0, y: 0, left: false, here: false }));
  private next = 0;

  constructor(scene: Scene) {
    const shape = new CircleGeometry(1, PRINTS.corners);
    shape.rotateX(-Math.PI / 2);
    this.copies = new FlatCopies(shape, groundLayer(PRINTS.color, PRINTS.opacity), PRINTS.max, GROUND_ORDER.print, PRINTS.y, true);
    scene.add(this.copies.mesh);
  }

  update(state: GameState): void {
    const soft = takesPrints(state.currentBiome, state.season);
    for (let i = 0; i < state.animals.length; i++) {
      const a = state.animals[i];
      this.follow(this.walkers[i], soft && a.active && !a.inWater, a.x, a.y, PRINTS.animal, state.timeSec);
    }
    this.follow(this.walkers[SPAWN.maxAnimals], soft, state.player.x, state.player.y, PRINTS.player, state.timeSec);

    for (let i = 0; i < PRINTS.max; i++) {
      const p = this.prints[i];
      if (p.bornSec === -Infinity) continue;
      const scale = printScale(state.timeSec - p.bornSec);
      if (scale === 1) continue; // it lies as it was made
      this.copies.lay(i, p.x, p.z, p.gait.width * scale, p.gait.length * scale, p.turn);
      if (scale === 0) p.bornSec = -Infinity;
    }
  }

  /** Make a print each time a walker has gone one step. A long jump is a new place, not a step. */
  private follow(walker: Walker, here: boolean, x: number, y: number, gait: Gait, nowSec: number): void {
    const dx = x - walker.x;
    const dy = y - walker.y;
    const far = Math.hypot(dx, dy);
    const steps = here && walker.here && far < gait.step * 2;
    if (steps && far < gait.step) return;
    if (steps) {
      const side = walker.left ? gait.side : -gait.side;
      const p = this.prints[this.next];
      p.x = x + (dy / far) * side;
      p.z = y - (dx / far) * side;
      p.turn = Math.atan2(dx, dy);
      p.gait = gait;
      p.bornSec = nowSec;
      this.copies.lay(this.next, p.x, p.z, gait.width, gait.length, p.turn);
      this.next = (this.next + 1) % PRINTS.max;
      walker.left = !walker.left;
    }
    walker.x = x;
    walker.y = y;
    walker.here = here;
  }
}

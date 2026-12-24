import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Scene } from 'three';
import { createGameState } from '../../game/GameState';
import { PRINTS, TIME } from '../../utils/constants';
import { Daylight, daylightAt, type Light } from '../daylight';
import { printScale, takesPrints, TrackPrints } from '../TrackPrints';

const at = (share: number): Light => daylightAt(share * TIME.cyclePeriodSec, { r: 0, g: 0, b: 0 });

describe('Daylight', () => {
  it('is full by day, and blue and lower at night', () => {
    expect(at((TIME.dayStart + TIME.duskStart) / 2)).toEqual({ r: 1, g: 1, b: 1 });
    const night = at(0.8);
    expect(night.b).toBeGreaterThan(night.r);
    expect(Math.min(night.r, night.g, night.b)).toBeGreaterThan(0.4); // light enough to play by
  });

  it('never jumps, also not at midnight', () => {
    for (let i = 0; i < 1000; i++) {
      const [a, b] = [at(i / 1000), at((i + 1) / 1000)];
      expect(Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b))).toBeLessThan(0.01);
    }
  });

  it('the cave has its own light, and a frozen scene shows it at once', () => {
    const night = 0.8 * TIME.cyclePeriodSec;
    expect(new Daylight().update({ timeSec: night, currentBiome: 'cave' }, 0, true)).toEqual({ r: 1, g: 1, b: 1 });
    expect(new Daylight().update({ timeSec: night, currentBiome: 'meadow' }, 0, true)).toEqual(at(0.8));
  });
});

describe('Footprints', () => {
  it('show in the snow and on soft ground only', () => {
    expect(takesPrints('meadow', 'winter')).toBe(true);
    expect(takesPrints('meadow', 'summer')).toBe(false);
    expect(takesPrints('coast', 'summer')).toBe(true);
    expect(takesPrints('cave', 'winter')).toBe(false);
  });

  it('last, then shrink away', () => {
    expect(printScale(PRINTS.lifeSec - PRINTS.fadeSec)).toBe(1);
    expect(printScale(PRINTS.lifeSec - PRINTS.fadeSec / 2)).toBeCloseTo(0.5);
    expect(printScale(PRINTS.lifeSec + 1)).toBe(0);
  });

  it('a walk leaves one print a step, a jump leaves none, and old prints go', () => {
    const scene = new Scene();
    const prints = new TrackPrints(scene);
    const mesh = scene.children[0] as InstancedMesh;
    const visible = (): number => {
      const m = new Matrix4();
      return Array.from({ length: PRINTS.max }, (_, i) => (mesh.getMatrixAt(i, m), m.determinant())).filter((d) => d !== 0).length;
    };
    const game = createGameState(3);
    game.season = 'winter';
    for (const a of game.animals) a.active = false;
    prints.update(game);
    for (let i = 0; i < 100; i++) {
      game.player.x += PRINTS.player.step / 10;
      prints.update(game);
    }
    expect(visible()).toBeGreaterThanOrEqual(9);
    expect(visible()).toBeLessThanOrEqual(10);
    game.player.x += 10;
    prints.update(game);
    expect(visible()).toBeLessThanOrEqual(10);
    game.timeSec += PRINTS.lifeSec + 1;
    prints.update(game);
    expect(visible()).toBe(0);
  });
});

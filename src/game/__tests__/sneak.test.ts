import { describe, expect, it } from 'vitest';
import { spawnAnimal, updateAnimal, createAnimalPool } from '../Animal';
import { finalCatchChance, settledMultiplier } from '../Catch';
import { computeStealthFactor, effectiveDetectionRadius, isSneaking, waryRadius } from '../Detection';
import { createGameState, missReason, update, type GameState } from '../GameState';
import { createIntent, paceKeys, stickAxes, stickPace } from '../Input';
import { createPlayer, updatePlayer } from '../Player';
import { createWorld } from '../World';
import { createRng } from '../../utils/rng';
import { CATCH, SIM_DT, SNEAK_PACE, SPECIES, STEALTH, TOUCH, TUNING } from '../../utils/constants';

/** The player's speed after half a second of holding these axes. */
function paceOf(axes: { moveX: number; moveY: number }): { speed: number; sneaking: boolean } {
  const player = createPlayer(0, 0);
  for (let t = 0; t < 0.5; t += SIM_DT) updatePlayer(player, { ...createIntent(), ...axes }, SIM_DT);
  return { speed: Math.hypot(player.vx, player.vy), sneaking: isSneaking(player) };
}

/** A game with one field mouse beside the player, and no other animals. */
function besideAMouse(): GameState {
  const game = createGameState(5);
  for (const a of game.animals) a.active = false;
  game.spawnTimer = 1e9;
  spawnAnimal(game.animals, 'fieldmouse', game.player.x + 1.6, game.player.y);
  return game;
}
const wait = (game: GameState, seconds: number, axes = {}): void => {
  for (let t = 0; t < seconds; t += SIM_DT) update(game, { ...createIntent(), ...axes }, SIM_DT);
};

describe('Sneaking: walking slowly is possible, on both kinds of controls', () => {
  it('a light push of the stick and a held Shift both count as sneaking', () => {
    const stick = paceOf(stickAxes(0, -TOUCH.stickRange * TOUCH.sneakEdge, TOUCH.stickRange));
    const keys = paceOf(paceKeys(new Set(['w', 'shift'])));
    expect(stick.sneaking && keys.sneaking).toBe(true);
    expect(stick.speed).toBeCloseTo(TUNING.maxSpeed * SNEAK_PACE, 5);
    expect(keys.speed).toBeCloseTo(stick.speed, 5);
  });

  it('a full push and the keys alone still run at the top speed, also on the diagonal', () => {
    for (const axes of [stickAxes(TOUCH.stickRange, 0, TOUCH.stickRange), paceKeys(new Set(['w'])), paceKeys(new Set(['w', 'd']))]) {
      expect(paceOf(axes).speed).toBeCloseTo(TUNING.maxSpeed, 5);
      expect(paceOf(axes).sneaking).toBe(false);
    }
  });

  it('a sneak on the diagonal is no faster than a straight one', () => {
    expect(paceOf(paceKeys(new Set(['w', 'd', 'shift']))).speed).toBeCloseTo(TUNING.maxSpeed * SNEAK_PACE, 5);
  });

  it('the stick rests in the middle, sneaks in the inner ring and speeds up smoothly outside it', () => {
    expect(stickPace(TOUCH.rest / 2)).toBe(0);
    expect(stickPace(TOUCH.sneakEdge)).toBe(SNEAK_PACE);
    expect(stickPace(TOUCH.sneakEdge + 0.001)).toBeCloseTo(SNEAK_PACE, 1);
    expect(stickPace(TOUCH.runAt)).toBe(1);
    expect(SNEAK_PACE).toBeLessThan(STEALTH.sneakSpeedFrac);
  });
});

describe('Wary: an animal looks up before it runs', () => {
  const RUNNING = computeStealthFactor(false, false);
  const flees = effectiveDetectionRadius(SPECIES.rabbit, RUNNING);
  const at = (dist: number) => {
    const rabbit = spawnAnimal(createAnimalPool(), 'rabbit', dist, 0)!;
    updateAnimal(rabbit, createPlayer(0, 0), createWorld(), createRng(7), SIM_DT, undefined, RUNNING);
    return rabbit;
  };

  it('between the two radii it stands still and faces the player', () => {
    const rabbit = at((flees + waryRadius(SPECIES.rabbit, RUNNING)) / 2);
    expect(rabbit).toMatchObject({ wary: true, aiState: 'wander', x: rabbit.prevX, y: rabbit.prevY });
    expect(rabbit.facingX).toBeCloseTo(-1);
  });

  it('inside the detection radius it runs, and further out it takes no notice', () => {
    expect(at(flees - 0.1)).toMatchObject({ wary: false, aiState: 'flee' });
    expect(at(waryRadius(SPECIES.rabbit, RUNNING) + 0.5).wary).toBe(false);
  });

  it('a sneaking player gets closer before it looks up', () => {
    expect(waryRadius(SPECIES.rabbit, computeStealthFactor(false, true))).toBeLessThan(waryRadius(SPECIES.rabbit, RUNNING));
  });
});

describe('Patience: an animal settles beside a player who waits', () => {
  it('settling raises the chance to the full factor', () => {
    const ctx = { dist: 1, tool: 'net', biome: 'meadow', correctBait: false, fleeing: false } as const;
    expect(settledMultiplier(0)).toBe(1);
    expect(finalCatchChance(SPECIES.quail, { ...ctx, settled: 1 }) / finalCatchChance(SPECIES.quail, ctx)).toBeCloseTo(CATCH.settledFactor);
  });

  it('it fills while the player waits, and starts again when they run', () => {
    const game = besideAMouse();
    wait(game, CATCH.settleSec / 2);
    expect(game.settled).toBeGreaterThan(0.3);
    expect(game.settled).toBeLessThan(0.7);
    wait(game, CATCH.settleSec);
    expect(game.settled).toBe(1);
    wait(game, 0.3, { moveX: 1 });
    expect(game.settled).toBe(0);
  });

  it('a miss names the most useful thing that was not done', () => {
    const game = besideAMouse();
    wait(game, 0.1);
    update(game, { ...createIntent(), catchPressed: true }, SIM_DT);
    const enc = game.encounter!;
    expect(missReason({ ...enc, fleeing: true, settled: 0 }, game.bait)).toBe('running');
    expect(missReason({ ...enc, fleeing: false, settled: 0.4 }, game.bait)).toBe('soon');
    expect(missReason({ ...enc, fleeing: false, settled: 1 }, game.bait)).toBe('bait');
    expect(missReason({ ...enc, fleeing: false, settled: 1 }, { ...game.bait, activeType: SPECIES.fieldmouse.bait, timer: 1 })).toBe('luck');
  });
});

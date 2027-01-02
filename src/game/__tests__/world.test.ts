import { describe, expect, it } from 'vitest';
import {
  clampActive,
  clampToUnlocked,
  createWorld,
  currentBiome,
  isInsideBiome,
  isUnlocked,
  sharedBorder,
  screenWay,
  unlockBiome,
  wayToLand,
  type BiomeId,
} from '../World';
import { createPlayer, updatePlayer } from '../Player';
import { createIntent } from '../Input';
import { BIOMES, PLAYER, SIM_DT } from '../../utils/constants';
import type { Vec2 } from '../../utils/math';

const MARGIN = PLAYER.radius;

/** Allocate a fresh clamp target per call (tests don't care about reuse). */
function clamp(x: number, y: number): Vec2 {
  const out: Vec2 = { x: 0, y: 0 };
  return clampToUnlocked(createWorld(), x, y, MARGIN, out);
}

describe('World — biome graph state', () => {
  it('starts with only the Meadow unlocked', () => {
    const w = createWorld();
    expect(isUnlocked(w, 'meadow')).toBe(true);
    expect(isUnlocked(w, 'woodland')).toBe(false);
    expect(isUnlocked(w, 'wetland')).toBe(false);
    expect(isUnlocked(w, 'highlands')).toBe(false);
  });

  it('wires adjacency symmetrically (every edge points back)', () => {
    const w = createWorld();
    for (const id of w.order) {
      for (const adj of w.biomes[id].def.adjacent) {
        expect(w.biomes[adj].def.adjacent).toContain(id);
      }
    }
  });
});

describe('World — containment geometry', () => {
  it('isInsideBiome matches the Meadow footprint', () => {
    const w = createWorld();
    expect(isInsideBiome(w, 'meadow', 0, 0)).toBe(true); // centre
    const b = BIOMES.meadow.bounds;
    expect(isInsideBiome(w, 'meadow', b.maxX, b.maxY)).toBe(true); // corner (inclusive)
    expect(isInsideBiome(w, 'meadow', b.maxX + 1, 0)).toBe(false); // just outside
  });

  it('currentBiome resolves the cell under a point, null when outside all', () => {
    const w = createWorld();
    expect(currentBiome(w, 0, 0)).toBe('meadow');
    // A point deep inside the (locked) Woodland cell still resolves to woodland.
    const wood = BIOMES.woodland.bounds;
    const cx = (wood.minX + wood.maxX) / 2;
    const cy = (wood.minY + wood.maxY) / 2;
    expect(currentBiome(w, cx, cy)).toBe('woodland');
    // Far outside every cell.
    expect(currentBiome(w, 9999, 9999)).toBeNull();
  });
});

describe('World — clampToUnlocked keeps the player in the Meadow', () => {
  it('leaves an interior point untouched', () => {
    const p = clamp(3, -4);
    expect(p.x).toBeCloseTo(3, 10);
    expect(p.y).toBeCloseTo(-4, 10);
  });

  it('clamps a point shoved past the Meadow edge back to the inset bound', () => {
    const b = BIOMES.meadow.bounds;
    const p = clamp(1000, 0);
    expect(p.x).toBeCloseTo(b.maxX - MARGIN, 10);
  });

  it('pulls a point that lies in a LOCKED neighbour back into the Meadow', () => {
    // A point inside the locked Woodland (north of the Meadow) must be clamped
    // out of it — back onto the shared Meadow edge, inset by the body radius.
    const wood = BIOMES.woodland.bounds;
    const cy = (wood.minY + wood.maxY) / 2; // deep in Woodland
    const p = clamp(0, cy);
    const meadow = BIOMES.meadow.bounds;
    expect(p.y).toBeCloseTo(meadow.maxY - MARGIN, 10);
    expect(isInsideBiome(createWorld(), 'woodland', p.x, p.y)).toBe(false);
  });

  it('clampActive is true at the boundary and false in the interior', () => {
    const w = createWorld();
    expect(clampActive(w, 0, 0, MARGIN)).toBe(false);
    expect(clampActive(w, 1000, 0, MARGIN)).toBe(true);
  });
});

describe('World — sharedBorder geometry', () => {
  it('finds the horizontal edge Meadow shares with Woodland', () => {
    const e = sharedBorder(BIOMES.meadow.bounds, BIOMES.woodland.bounds);
    expect(e).not.toBeNull();
    // Horizontal edge => constant y at the Meadow's far edge.
    expect(e!.y1).toBe(e!.y2);
    expect(e!.y1).toBe(BIOMES.meadow.bounds.maxY);
  });

  it('returns null for non-touching cells (Meadow vs Highlands, diagonal)', () => {
    expect(sharedBorder(BIOMES.meadow.bounds, BIOMES.highlands.bounds)).toBeNull();
  });
});

describe('WILDTRAILS-T53 the way to the land the chip names', () => {
  /** Push the stick the way the arrow says, every step, until the player is in `to` (or the steps run out). */
  function follow(world: ReturnType<typeof createWorld>, x: number, y: number, to: BiomeId): BiomeId | null {
    const p = createPlayer(x, y);
    const intent = createIntent();
    for (let i = 0; i < 6000; i++) {
      const here = currentBiome(world, p.x, p.y);
      if (here === to || here === null) return here;
      const way = wayToLand(world, here, p.x, p.y, to);
      if (way === null) return here;
      const a = (way * Math.PI) / 4;
      intent.moveX = Math.sin(a);
      intent.moveY = -Math.cos(a);
      updatePlayer(p, intent, SIM_DT, world);
    }
    return currentBiome(world, p.x, p.y);
  }

  it('screenWay names the eight ways on the screen, clockwise from up', () => {
    // A stick pushed along a way moves the player along the ground direction that screenWay maps back to it.
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const p = createPlayer(0, 0);
      const intent = createIntent();
      intent.moveX = Math.sin(a);
      intent.moveY = -Math.cos(a);
      updatePlayer(p, intent, SIM_DT, createWorld());
      expect(screenWay(p.vx, p.vy), `way ${k}`).toBe(k);
    }
  });

  it('WILDTRAILS-T53 a player who follows the arrow arrives in the land', () => {
    for (const land of ['woodland', 'hedgerow', 'wetland'] as const) {
      const w = createWorld();
      unlockBiome(w, land);
      expect(follow(w, 0, 0, land), land).toBe(land);
    }
  });

  it('WILDTRAILS-T53 the arrow leads through open lands only', () => {
    const w = createWorld();
    unlockBiome(w, 'woodland');
    unlockBiome(w, 'wetland'); // the Highlands stay locked
    const wet = BIOMES.wetland.bounds;
    const cx = (wet.minX + wet.maxX) / 2;
    const cy = (wet.minY + wet.maxY) / 2;
    const toMeadow = wayToLand(w, 'wetland', cx, cy, 'meadow');
    const toWoodland = wayToLand(w, 'wetland', cx, cy, 'woodland');
    expect(toMeadow).not.toBeNull();
    expect(toWoodland).toBe(toMeadow); // back to the Meadow, not across the closed corner
    const wood = BIOMES.woodland.bounds;
    const straight = screenWay((wood.minX + wood.maxX) / 2 - cx, (wood.minY + wood.maxY) / 2 - cy);
    expect(toWoodland).not.toBe(straight);
    expect(follow(w, cx, cy, 'woodland')).toBe('woodland');
  });

  it('WILDTRAILS-T53 a locked land has no arrow', () => {
    const w = createWorld();
    for (const land of ['woodland', 'wetland', 'highlands', 'hedgerow'] as const) {
      expect(wayToLand(w, 'meadow', 0, 0, land), land).toBeNull();
    }
    expect(wayToLand(w, 'meadow', 0, 0, 'meadow')).toBeNull(); // already there
    unlockBiome(w, 'woodland');
    expect(wayToLand(w, 'meadow', 0, 0, 'highlands')).toBeNull(); // still locked, though a neighbour is open
  });

  it('keeps its route until the lands change, then finds the new one', () => {
    const w = createWorld();
    unlockBiome(w, 'woodland');
    const before = wayToLand(w, 'meadow', 0, 0, 'woodland');
    expect(wayToLand(w, 'meadow', 5, -3, 'woodland')).toBe(before);
    expect(wayToLand(w, 'meadow', 0, 0, 'wetland')).toBeNull();
    unlockBiome(w, 'wetland');
    expect(wayToLand(w, 'meadow', 0, 0, 'wetland')).not.toBeNull();
  });
});

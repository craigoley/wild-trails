import { describe, expect, it } from 'vitest';
import { Color, Mesh, MeshBasicMaterial, Scene, type Material } from 'three';
import { groundSeason, gradedGround, WorldRenderer } from '../WorldRenderer';
import { buildAnimalModel, buildPlayerModel } from '../models/builders';
import { createWorld } from '../../game/World';
import { BIOMES, BIOME_ORDER, SEASONAL, SNOW_BIOMES, SPECIES, SPECIES_ORDER, type BiomeId, type Season } from '../../utils/constants';

/**
 * Winter must not hide the animals. The snow plane was painted over the player and the animals, because three draws every
 * transparent material after every opaque one, whatever the depth settings say. These pin the draw order and the colours.
 */
const meshes = (root: Scene | ReturnType<typeof buildAnimalModel>): Mesh[] => {
  const out: Mesh[] = [];
  root.traverse((o) => { if (o instanceof Mesh) out.push(o); });
  return out;
};

function snowPlanes(season: Season): Mesh[] {
  const scene = new Scene();
  const world = createWorld();
  for (const id of world.order) world.biomes[id].unlocked = true;
  new WorldRenderer(scene, world).setSeason(season);
  return meshes(scene).filter((m) => m.material instanceof MeshBasicMaterial && m.material.color.getHex() === SEASONAL.snow.color && m.visible);
}

/** CIE76 colour distance: about 2 is the smallest difference a person sees, and 20 is plain at a glance. */
function distance(a: Color, b: Color): number {
  const lab = (c: Color): number[] => {
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * c.r + 0.3576 * c.g + 0.1805 * c.b) / 0.9505);
    const y = f(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
    const z = f((0.0193 * c.r + 0.1192 * c.g + 0.9505 * c.b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** The ground a player sees in winter: the graded ground with the snow blended over it, as the canvas blends (in sRGB). */
function winterGround(id: BiomeId): Color {
  const ground = new Color(gradedGround(BIOMES[id].color, groundSeason(id, 'winter'), 0)).convertLinearToSRGB();
  const snow = new Color(SEASONAL.snow.color).convertLinearToSRGB();
  return (SNOW_BIOMES[id] ? ground.lerp(snow, SEASONAL.snow.opacity) : ground).convertSRGBToLinear();
}

describe('winter snow', () => {
  it('lies under the player and the animals, never over them', () => {
    const planes = snowPlanes('winter');
    expect(planes).toHaveLength(BIOME_ORDER.filter((id) => SNOW_BIOMES[id]).length);
    const cast = [buildPlayerModel().group, ...SPECIES_ORDER.map((id) => buildAnimalModel(SPECIES[id]))].flatMap(meshes);
    const firstOfCast = Math.min(...cast.map((m) => m.renderOrder));
    expect(cast.some((m) => (m.material as Material).transparent)).toBe(false);
    for (const plane of planes) {
      expect((plane.material as Material).transparent).toBe(false); // the same pass as the cast, so renderOrder decides
      expect(plane.renderOrder).toBeLessThan(firstOfCast);
      expect(plane.renderOrder).toBeGreaterThan(0); // after the ground, or the ground would cover the snow
    }
  });

  it('shows in winter only', () => {
    for (const season of ['spring', 'summer', 'autumn'] as const) expect(snowPlanes(season)).toHaveLength(0);
  });

  it('leaves the cave, the desert and the savanna in their own colours', () => {
    for (const id of BIOME_ORDER) {
      expect(groundSeason(id, 'winter')).toBe(['cave', 'desert', 'savanna'].includes(id) ? 'summer' : 'winter');
      expect(groundSeason(id, 'autumn')).toBe('autumn');
    }
  });

  it('sets the animals off at least as well as the summer ground does', () => {
    const inSnow = SPECIES_ORDER.map((id) => SPECIES[id]).filter((s) => SNOW_BIOMES[s.biome]);
    const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
    const winter = inSnow.map((s) => distance(new Color(s.color), winterGround(s.biome)));
    const summer = inSnow.map((s) => distance(new Color(s.color), new Color(gradedGround(BIOMES[s.biome].color, 'summer', 0))));
    expect(median(winter)).toBeGreaterThan(median(summer));
    expect(Math.min(...winter)).toBeGreaterThan(10); // even the white birds
  });
});

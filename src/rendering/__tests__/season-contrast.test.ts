import { describe, expect, it } from 'vitest';
import { Box3, Color, Mesh, MeshBasicMaterial, Scene, Vector3, type Material } from 'three';
import { groundSeason, gradedGround, WorldRenderer } from '../WorldRenderer';
import { buildAnimalModel, buildPlayerModel } from '../models/builders';
import { createWorld } from '../../game/World';
import { ANIMAL_MODEL_BASE, BIOMES, BIOME_ORDER, SEASONAL, SNOW_BIOMES, SPECIES, SPECIES_MODEL, SPECIES_ORDER, type BiomeId, type Season, type SpeciesId } from '../../utils/constants';

/**
 * A season must not hide the animals. The snow plane was painted over the player and the animals, because three draws every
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

/** The ground a player sees: the graded ground, in winter with the snow blended over it as the canvas blends (in sRGB). */
function groundSeen(id: BiomeId, season: Season): Color {
  const ground = new Color(gradedGround(BIOMES[id].color, groundSeason(id, season), 0));
  if (season !== 'winter' || !SNOW_BIOMES[id]) return ground;
  const snow = new Color(SEASONAL.snow.color).convertLinearToSRGB();
  return ground.convertLinearToSRGB().lerp(snow, SEASONAL.snow.opacity).convertSRGBToLinear();
}

describe('seasons and the cast', () => {
  it('snow lies under the player and the animals, never over them', () => {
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

  it('snow shows in winter only', () => {
    for (const season of ['spring', 'summer', 'autumn'] as const) expect(snowPlanes(season)).toHaveLength(0);
  });

  it('no season recolours the cave, the desert and the savanna', () => {
    for (const id of BIOME_ORDER) {
      const seasonless = ['cave', 'desert', 'savanna'].includes(id);
      for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) expect(groundSeason(id, season)).toBe(seasonless ? 'summer' : season);
    }
  });

  // Unlit colours, so these read higher than on screen: on screen the medians are 24 (spring, summer), 28 (autumn) and 49.
  // The old dark amber autumn, where brown animals were hard to find, scored 29 here.
  it.each(['spring', 'summer', 'autumn', 'winter'] as const)('%s ground sets the animals off', (season) => {
    const cast = SPECIES_ORDER.map((id) => SPECIES[id]).filter((s) => SNOW_BIOMES[s.biome]);
    const distances = cast.map((s) => distance(new Color(s.color), groundSeen(s.biome, season))).sort((a, b) => a - b);
    expect(distances[distances.length >> 1]).toBeGreaterThan(30);
  });

  it('lets even a white bird stand out on the snow', () => {
    const cast = SPECIES_ORDER.map((id) => SPECIES[id]).filter((s) => SNOW_BIOMES[s.biome]);
    expect(Math.min(...cast.map((s) => distance(new Color(s.color), groundSeen(s.biome, 'winter'))))).toBeGreaterThan(10);
  });
});

const COAST_BIRDS = ['linnet', 'brentgoose', 'turnstone', 'herringgull'] as const;

/** What a person sees of a model: how tall and how long it is drawn (the model faces +z, so z is its length). */
function drawn(id: SpeciesId): { height: number; length: number; ratio: number } {
  const size = new Box3().setFromObject(buildAnimalModel(SPECIES[id])).getSize(new Vector3());
  return { height: size.y, length: size.z, ratio: size.y / size.z };
}
/** How far apart two numbers are, as a fraction of the larger. */
const apart = (a: number, b: number): number => Math.abs(a - b) / Math.max(a, b);
/** The model's parts, in the order buildBird adds them: body, two legs, head, beak, crest, then any outline extras. */
const partsOf = (id: SpeciesId): Mesh[] => meshes(buildAnimalModel(SPECIES[id]));
const boxOf = (m: Mesh): Box3 => new Box3().setFromObject(m);

describe('the Coast birds', () => {
  it('WILDTRAILS-T26 the four Coast birds have four different outlines', () => {
    for (let i = 0; i < COAST_BIRDS.length; i++) {
      for (let j = i + 1; j < COAST_BIRDS.length; j++) {
        const a = drawn(COAST_BIRDS[i]);
        const b = drawn(COAST_BIRDS[j]);
        const gap = Math.max(apart(a.height, b.height), apart(a.length, b.length), apart(a.ratio, b.ratio));
        expect(gap, `${COAST_BIRDS[i]} vs ${COAST_BIRDS[j]}`).toBeGreaterThanOrEqual(0.25);
      }
    }
  });

  it('WILDTRAILS-T26 the Coast birds are sized as their own profiles say', () => {
    const linnet = drawn('linnet');
    for (const other of ['brentgoose', 'turnstone', 'herringgull'] as const) {
      const o = drawn(other);
      expect(linnet.height, other).toBeLessThan(o.height);
      expect(linnet.length, other).toBeLessThan(o.length);
    }
    for (const big of ['brentgoose', 'herringgull'] as const) {
      expect(drawn(big).length, big).toBeGreaterThanOrEqual(1.5 * linnet.length);
    }
  });

  it("WILDTRAILS-T26 the goose has a neck and the gull's wings reach past its tail", () => {
    // Goose: a neck cylinder on the midline, and a head standing above the body's top.
    const goose = partsOf('brentgoose');
    const gooseBody = boxOf(goose[0]);
    const neck = goose.filter((m) => m.geometry.type === 'CylinderGeometry' && m.position.x === 0);
    expect(neck).toHaveLength(1);
    const head = boxOf(goose[3]);
    expect(head.min.y).toBeGreaterThan(gooseBody.max.y); // the whole head clears the top of the body
    expect(head.max.y - gooseBody.max.y).toBeGreaterThanOrEqual(SPECIES_MODEL.brentgoose.neckLengthR! * SPECIES.brentgoose.size);
    expect(boxOf(neck[0]).max.y).toBeGreaterThanOrEqual(head.min.y);
    expect(boxOf(neck[0]).min.y).toBeLessThanOrEqual(gooseBody.max.y);

    // Gull: two wings off the midline, each ending behind everything else the bird draws, tail included.
    const gull = partsOf('herringgull');
    const wings = gull.filter((m) => m.geometry.type === 'SphereGeometry' && m.position.x !== 0);
    expect(wings).toHaveLength(2);
    const rest = gull.filter((m) => !wings.includes(m));
    const tail = rest.filter((m) => m.geometry.type === 'BoxGeometry');
    expect(tail).toHaveLength(1);
    const restBack = Math.min(...rest.map((m) => boxOf(m).min.z));
    for (const w of wings) expect(boxOf(w).min.z).toBeLessThan(restBack - 0.25 * SPECIES.herringgull.size);
  });

  it('WILDTRAILS-T26 a bird with no outline settings builds as before', () => {
    const cfg = SPECIES_MODEL.robin;
    expect(cfg.neckLengthR ?? cfg.wingLengthR ?? cfg.birdLegR ?? cfg.tailLengthR).toBeUndefined();
    const B = ANIMAL_MODEL_BASE;
    const s = SPECIES.robin.size;
    const parts = partsOf('robin');
    expect(parts).toHaveLength(6);
    const bodyR = s * B.bodyRadiusR * 1.15;
    const legH = s * B.legHeightR * 0.7;
    const bodyY = legH + bodyR;
    const headR = s * B.headRadiusR * 0.85;
    const at = (m: Mesh): number[] => [m.position.x, m.position.y, m.position.z];
    expect(at(parts[0])).toEqual([0, bodyY, 0]);
    expect(at(parts[1])).toEqual([-bodyR * 0.4, legH / 2, 0]);
    expect(at(parts[2])).toEqual([bodyR * 0.4, legH / 2, 0]);
    expect(at(parts[3])).toEqual([0, bodyY + bodyR * 0.7, bodyR * 0.55]);
    const head = boxOf(parts[3]);
    expect(head.max.y).toBeCloseTo(bodyY + bodyR * 0.7 + headR, 6);
    const whole = new Box3().setFromObject(buildAnimalModel(SPECIES.robin));
    expect(whole.min.y).toBeCloseTo(0, 6);
    expect(whole.max.z).toBeGreaterThan(head.max.z); // the beak is the front-most part
  });

  it('WILDTRAILS-T26 the Coast birds catch as before', () => {
    const before = {
      linnet: { baseCatchRate: 0.5, baseFleeSpeed: 2.8, detectionRadius: 2.6, bait: 'seeds' },
      brentgoose: { baseCatchRate: 0.38, baseFleeSpeed: 3.6, detectionRadius: 3.4, bait: 'greens' },
      turnstone: { baseCatchRate: 0.34, baseFleeSpeed: 4.0, detectionRadius: 3.4, bait: 'insects' },
      herringgull: { baseCatchRate: 0.32, baseFleeSpeed: 3.8, detectionRadius: 3.6, bait: 'fish' },
    };
    for (const id of COAST_BIRDS) {
      const { baseCatchRate, baseFleeSpeed, detectionRadius, bait } = SPECIES[id];
      expect({ baseCatchRate, baseFleeSpeed, detectionRadius, bait }, id).toEqual(before[id]);
    }
  });
});

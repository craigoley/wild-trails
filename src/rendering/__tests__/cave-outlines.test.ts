import { describe, expect, it } from 'vitest';
import { Box3, Mesh, Vector3, type Group } from 'three';
import { SPECIES, SPECIES_MODEL, SPECIES_ORDER, type ModelKind, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const BATS: SpeciesId[] = ['pipistrelle', 'daubentonbat', 'longearedbat', 'horseshoebat'];
const CAVE: SpeciesId[] = [...BATS, 'eel'];

interface Outline { width: number; height: number; length: number; minY: number }
function outline(g: Group): Outline {
  const b = new Box3().setFromObject(g);
  const size = b.getSize(new Vector3());
  return { width: size.x, height: size.y, length: size.z, minY: b.min.y };
}
const of = (id: SpeciesId): Outline => outline(buildAnimalModel(SPECIES[id]));
const meshes = (g: Group): Mesh[] => {
  const out: Mesh[] = [];
  g.traverse((o) => { if (o instanceof Mesh) out.push(o); });
  return out;
};
/** How far apart two numbers are, as a fraction of the larger. */
const apart = (a: number, b: number): number => Math.abs(a - b) / Math.max(a, b);

describe('Cave outlines', () => {
  it('WILDTRAILS-T25 every cave bat is built with wings, not as a bird', () => {
    const robin = of('robin');
    expect(robin.length).toBeGreaterThan(robin.width);
    for (const id of BATS) expect(SPECIES_MODEL[id].kind).toBe('bat');
    for (const id of ['pipistrelle', 'daubentonbat', 'longearedbat'] as const) {
      const o = of(id);
      expect(o.width).toBeGreaterThan(o.length);
    }
  });

  it('WILDTRAILS-T25 the eel lies long and low with no legs', () => {
    expect(SPECIES_MODEL.eel.kind).toBe('eel');
    const g = buildAnimalModel(SPECIES.eel);
    const o = outline(g);
    expect(o.length).toBeGreaterThanOrEqual(4 * o.height);
    // No upright limb: every part is longer than it is tall, and none stands apart from the body line.
    for (const m of meshes(g)) {
      const b = new Box3().setFromObject(m).getSize(new Vector3());
      expect(b.y).toBeLessThan(b.z);
    }
  });

  it('WILDTRAILS-T25 the long-eared and horseshoe bats have their own outlines', () => {
    const o = Object.fromEntries(BATS.map((id) => [id, of(id)])) as Record<(typeof BATS)[number], Outline>;
    const tallest = BATS.reduce((a, b) => (o[b].height > o[a].height ? b : a));
    const narrowest = BATS.reduce((a, b) => (o[b].width < o[a].width ? b : a));
    expect(tallest).toBe('longearedbat');
    expect(narrowest).toBe('horseshoebat');
  });

  it('WILDTRAILS-T25 the five cave animals have five different outlines', () => {
    for (let i = 0; i < CAVE.length; i++) {
      for (let j = i + 1; j < CAVE.length; j++) {
        const a = of(CAVE[i]);
        const b = of(CAVE[j]);
        const wide = apart(a.width / a.length, b.width / b.length);
        const tall = apart(a.height / a.length, b.height / b.length);
        expect(Math.max(wide, tall), `${CAVE[i]} vs ${CAVE[j]}`).toBeGreaterThanOrEqual(0.1);
      }
    }
  });

  it('WILDTRAILS-T25 every cave model still stands on the ground', () => {
    for (const id of CAVE) expect(of(id).minY, id).toBeCloseTo(0, 5);
  });

  it('WILDTRAILS-T25 every animal still draws over the world', () => {
    for (const id of SPECIES_ORDER) {
      const all = meshes(buildAnimalModel(SPECIES[id]));
      expect(all.length, id).toBeGreaterThan(0);
      for (const m of all) {
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        expect(m.renderOrder, id).toBe(ENTITY_RENDER_ORDER);
        expect(mat.transparent, id).toBe(false);
        expect(mat.opacity, id).toBe(1);
      }
    }
  });

  it('WILDTRAILS-T25 animals outside the cave keep their shape kind', () => {
    // Every species outside the Cave that is not a plain BIRD build, as it stood before the Cave got its own shapes.
    const notBird: Partial<Record<SpeciesId, ModelKind>> = {
      fieldmouse: 'mouse', rabbit: 'rabbit', hedgehog: 'hedgehog', redsquirrel: 'squirrel', badger: 'mouse',
      roedeer: 'rabbit', frog: 'frog', mountainhare: 'rabbit', watervole: 'mouse', otter: 'mouse',
      greyseal: 'mouse', reddeer: 'rabbit', pinemarten: 'mouse', bankvole: 'mouse', harvestmouse: 'mouse',
      dormouse: 'mouse', deserttortoise: 'hedgehog', jackrabbit: 'rabbit', cottontail: 'rabbit',
      kangaroorat: 'mouse', kitfox: 'mouse', lion: 'mouse', zebra: 'mouse', wildebeest: 'mouse',
      gazelle: 'mouse', giraffe: 'giraffe', elephant: 'elephant',
    };
    for (const id of SPECIES_ORDER) {
      if (CAVE.includes(id)) continue;
      expect(SPECIES_MODEL[id].kind, id).toBe(notBird[id] ?? 'bird');
    }
  });
});

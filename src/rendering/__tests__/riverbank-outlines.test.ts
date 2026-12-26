import { describe, expect, it } from 'vitest';
import { Box3, ConeGeometry, Mesh, MeshStandardMaterial, Vector3, type Group } from 'three';
import { ANIMAL_MODEL_BASE, SPECIES, SPECIES_MODEL, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const BIRDS: SpeciesId[] = ['greywagtail', 'reedbunting', 'dipper', 'kingfisher'];

interface Outline { width: number; height: number; length: number; minY: number; maxY: number }
const box = (o: Group | Mesh): Box3 => new Box3().setFromObject(o);
function outline(g: Group): Outline {
  const b = box(g);
  const size = b.getSize(new Vector3());
  return { width: size.x, height: size.y, length: size.z, minY: b.min.y, maxY: b.max.y };
}
const build = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const of = (id: SpeciesId): Outline => outline(build(id));
const meshes = (g: Group): Mesh[] => {
  const out: Mesh[] = [];
  g.traverse((o) => { if (o instanceof Mesh) out.push(o); });
  return out;
};
const colourOf = (m: Mesh): number => (m.material as MeshStandardMaterial).color.getHex();
/** The bird's tail: the cone drawn in the body colour (the beak and crest take the accent colour). */
const tailOf = (id: SpeciesId): Mesh | undefined =>
  meshes(build(id)).find((m) => m.geometry instanceof ConeGeometry && colourOf(m) === SPECIES[id].color);
/** The bird's body: its first mesh, the egg-ish sphere. */
const bodyOf = (id: SpeciesId): Mesh => meshes(build(id))[0];
/** How far apart two numbers are, as a fraction of the larger (by size). */
const apart = (a: number, b: number): number => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.EPSILON);
const riverbank = (): SpeciesId[] => SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'riverbank');
const tailSize = (id: SpeciesId): Vector3 => box(tailOf(id)!).getSize(new Vector3());

describe('Riverbank outlines', () => {
  it('WILDTRAILS-T28 each riverbank bird has its own tail', () => {
    for (const id of BIRDS) expect(tailOf(id), id).toBeDefined();
    const len = (id: SpeciesId): number => (SPECIES_MODEL[id].tailLengthR ?? 0) * SPECIES[id].size;
    // The wagtail's is the longest, the kingfisher's the shortest.
    for (const id of BIRDS) {
      if (id !== 'greywagtail') expect(len('greywagtail')).toBeGreaterThan(len(id));
      if (id !== 'kingfisher') expect(len('kingfisher')).toBeLessThan(len(id));
    }
    // The wagtail's tail runs behind the body for longer than the body is deep.
    expect(tailSize('greywagtail').z).toBeGreaterThan(box(bodyOf('greywagtail')).getSize(new Vector3()).z);
    // The dipper's tail tip stands higher than its back.
    expect(box(tailOf('dipper')!).max.y).toBeGreaterThan(box(bodyOf('dipper')).max.y);
    // The reed bunting's droops; the wagtail's and the kingfisher's are level.
    expect(SPECIES_MODEL.reedbunting.tailCockRad).toBeLessThan(0);
    expect(SPECIES_MODEL.greywagtail.tailCockRad).toBe(0);
    expect(SPECIES_MODEL.kingfisher.tailCockRad).toBe(0);
    // The tail is thin and flat, and sits behind the body (-z).
    for (const id of BIRDS) {
      const t = tailSize(id);
      expect(t.y, id).toBeLessThan(t.x + t.z);
      expect(box(tailOf(id)!).min.z, id).toBeLessThan(box(bodyOf(id)).min.z);
    }
  });

  it('WILDTRAILS-T28 the riverbank birds have no crest', () => {
    for (const id of BIRDS) {
      expect(SPECIES_MODEL[id].crestHeightR, id).toBe(0);
      // body, tail, two legs, head and beak — and no plume.
      expect(meshes(build(id)).length, id).toBe(6);
      const accentCones = meshes(build(id)).filter(
        (m) => m.geometry instanceof ConeGeometry && colourOf(m) === SPECIES_MODEL[id].accent,
      );
      expect(accentCones.length, `${id} has only its beak in the accent cone`).toBe(1);
    }
  });

  it('WILDTRAILS-T28 the four riverbank birds have four different outlines', () => {
    const shape = (id: SpeciesId): { ratio: number; pitch: number } => {
      const o = of(id);
      return { ratio: o.length / o.height, pitch: SPECIES_MODEL[id].tailCockRad ?? 0 };
    };
    for (let i = 0; i < BIRDS.length; i++) {
      for (let j = i + 1; j < BIRDS.length; j++) {
        const a = shape(BIRDS[i]);
        const b = shape(BIRDS[j]);
        // The pitch is judged against the dipper's steepest cock, so a flat 0 against a flat 0 is no difference.
        const pitchGap = Math.abs(a.pitch - b.pitch) / Math.max(Math.abs(SPECIES_MODEL.dipper.tailCockRad ?? 1), Number.EPSILON);
        expect(Math.max(apart(a.ratio, b.ratio), pitchGap), `${BIRDS[i]} vs ${BIRDS[j]}`).toBeGreaterThanOrEqual(0.1);
      }
    }
  });

  it('WILDTRAILS-T28 the otter is long and low beside the water vole', () => {
    const otter = of('otter');
    const vole = of('watervole');
    expect(otter.length / otter.height).toBeGreaterThanOrEqual(1.3 * (vole.length / vole.height));
    expect(SPECIES_MODEL.otter.bodyLengthR!).toBeGreaterThan(ANIMAL_MODEL_BASE.bodyLengthR);
    expect(SPECIES_MODEL.otter.legHeightR!).toBeLessThan(ANIMAL_MODEL_BASE.legHeightR);
    expect(SPECIES_MODEL.watervole.bodyLengthR!).toBeLessThan(ANIMAL_MODEL_BASE.bodyLengthR);
    // Stands lower on its legs, measured against its own size.
    const legTop = (id: SpeciesId): number => (SPECIES_MODEL[id].legHeightR ?? ANIMAL_MODEL_BASE.legHeightR);
    expect(legTop('otter')).toBeLessThan(legTop('watervole'));
  });

  it('WILDTRAILS-T28 every riverbank model still stands on the ground', () => {
    expect(riverbank().length).toBe(6);
    for (const id of riverbank()) expect(of(id).minY, id).toBeCloseTo(0, 5);
  });

  it('WILDTRAILS-T28 every riverbank animal still draws over the world', () => {
    for (const id of riverbank()) {
      for (const m of meshes(build(id))) {
        expect(m.renderOrder, id).toBe(ENTITY_RENDER_ORDER);
        const mat = m.material as MeshStandardMaterial;
        expect(mat.transparent, id).toBe(false);
        expect(mat.opacity, id).toBe(1);
      }
    }
  });

  it('WILDTRAILS-T28 a bird with no tail still builds as before', () => {
    expect(SPECIES_MODEL.robin.tailLengthR).toBeUndefined();
    const g = build('robin');
    // body, two legs, head, beak, crest — and nothing else.
    expect(meshes(g).length).toBe(6);
    const crest = meshes(g)[5];
    expect(crest.geometry).toBeInstanceOf(ConeGeometry);
    expect((crest.geometry as ConeGeometry).parameters.height).toBeCloseTo(SPECIES.robin.size * SPECIES_MODEL.robin.crestHeightR!, 5);
    expect(tailOf('robin')).toBeUndefined();
  });

  it('WILDTRAILS-T28 a quadruped with no overrides still builds as before', () => {
    expect(SPECIES_MODEL.badger.bodyLengthR).toBeUndefined();
    expect(SPECIES_MODEL.badger.legHeightR).toBeUndefined();
    const s = SPECIES.badger.size;
    const legs = meshes(build('badger')).filter(
      (m) => m.geometry.type === 'CylinderGeometry' && Math.abs(box(m).min.y) < 1e-5 && box(m).max.y < s,
    );
    // Four legs, each ANIMAL_MODEL_BASE.legHeightR × size tall.
    expect(legs.length).toBe(4);
    for (const l of legs) expect(box(l).getSize(new Vector3()).y).toBeCloseTo(s * ANIMAL_MODEL_BASE.legHeightR, 5);
    // The body capsule is ANIMAL_MODEL_BASE.bodyLengthR × size long.
    const body = meshes(build('badger')).find((m) => m.geometry.type === 'CapsuleGeometry')!;
    expect(box(body).getSize(new Vector3()).z).toBeCloseTo(s * ANIMAL_MODEL_BASE.bodyLengthR, 5);
  });
});

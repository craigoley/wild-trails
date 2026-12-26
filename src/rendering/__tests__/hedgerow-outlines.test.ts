import { describe, expect, it } from 'vitest';
import { Box3, ConeGeometry, Mesh, MeshStandardMaterial, Vector3, type Group } from 'three';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const YELLOWHAMMER: SpeciesId = 'yellowhammer';
const WHITETHROAT: SpeciesId = 'whitethroat';
const BIRDS: SpeciesId[] = [YELLOWHAMMER, WHITETHROAT];

const box = (o: Group | Mesh): Box3 => new Box3().setFromObject(o);
const build = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const meshes = (g: Group): Mesh[] => {
  const out: Mesh[] = [];
  g.traverse((o) => { if (o instanceof Mesh) out.push(o); });
  return out;
};
const colourOf = (m: Mesh): number => (m.material as MeshStandardMaterial).color.getHex();
/** The bird's body: its first mesh, the egg-ish sphere. */
const bodyOf = (id: SpeciesId): Mesh => meshes(build(id))[0];
/** The two legs: the cylinders that touch the ground. */
const legsOf = (id: SpeciesId): Mesh[] =>
  meshes(build(id)).filter((m) => m.geometry.type === 'CylinderGeometry' && Math.abs(box(m).min.y) < 1e-5);
/** The tail: the one box mesh. */
const tailOf = (id: SpeciesId): Mesh => {
  const tails = meshes(build(id)).filter((m) => m.geometry.type === 'BoxGeometry');
  expect(tails.length, id).toBe(1);
  return tails[0];
};
/** How far the tail tip reaches behind the back of the body (positive = behind). */
const reach = (id: SpeciesId): number => box(bodyOf(id)).min.z - box(tailOf(id)).min.z;
const legHeight = (id: SpeciesId): number => box(legsOf(id)[0]).getSize(new Vector3()).y;
const apart = (a: number, b: number): number => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.EPSILON);
const hedgerow = (): SpeciesId[] => SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'hedgerow');

describe('Hedgerow outlines', () => {
  it('WILDTRAILS-T35 the yellowhammer trails a long level tail', () => {
    expect(Math.abs(tailOf(YELLOWHAMMER).rotation.x)).toBeLessThanOrEqual(0.05);
    expect(reach(YELLOWHAMMER)).toBeGreaterThan(0);
    expect(reach(YELLOWHAMMER)).toBeGreaterThan(reach(WHITETHROAT));
  });

  it('WILDTRAILS-T35 the whitethroat sits low and cocks its tail', () => {
    expect(tailOf(WHITETHROAT).rotation.x).toBeGreaterThanOrEqual(0.4);
    expect(legsOf(WHITETHROAT).length).toBe(2);
    expect(legsOf(YELLOWHAMMER).length).toBe(2);
    expect(legHeight(WHITETHROAT)).toBeLessThan(legHeight(YELLOWHAMMER));
  });

  it('WILDTRAILS-T35 the hedgerow birds have no crest', () => {
    for (const id of BIRDS) {
      const cones = meshes(build(id)).filter((m) => m.geometry instanceof ConeGeometry);
      // The beak is the only cone: a crest would be a second one.
      expect(cones.length, `${id} has only its beak as a cone`).toBe(1);
    }
  });

  it('WILDTRAILS-T35 the two hedgerow birds have two different outlines', () => {
    const shape = (id: SpeciesId): { height: number; length: number; ratio: number; pitch: number } => {
      const size = box(build(id)).getSize(new Vector3());
      return { height: size.y, length: size.z, ratio: size.z / size.y, pitch: tailOf(id).rotation.x };
    };
    const a = shape(YELLOWHAMMER);
    const b = shape(WHITETHROAT);
    const gap = Math.max(apart(a.height, b.height), apart(a.length, b.length), apart(a.ratio, b.ratio));
    expect(gap >= 0.15 || Math.abs(a.pitch - b.pitch) >= 0.4).toBe(true);
  });

  it('WILDTRAILS-T35 every hedgerow model still stands on the ground', () => {
    expect(hedgerow().length).toBe(4);
    for (const id of hedgerow()) expect(box(build(id)).min.y, id).toBeCloseTo(0, 5);
  });

  it('WILDTRAILS-T35 every hedgerow animal still draws over the world', () => {
    for (const id of hedgerow()) {
      for (const m of meshes(build(id))) {
        expect(m.renderOrder, id).toBe(ENTITY_RENDER_ORDER);
        const mat = m.material as MeshStandardMaterial;
        expect(mat.transparent, id).toBe(false);
        expect(mat.opacity, id).toBe(1);
      }
    }
  });

  it('WILDTRAILS-T35 the hedgerow birds catch as before', () => {
    const y = SPECIES[YELLOWHAMMER];
    expect([y.size, y.baseCatchRate, y.baseFleeSpeed, y.detectionRadius, y.bait, y.activityWindow, y.color])
      .toEqual([0.42, 0.4, 3.4, 3.2, 'seeds', 'day', 0xe8c84a]);
    const w = SPECIES[WHITETHROAT];
    expect([w.size, w.baseCatchRate, w.baseFleeSpeed, w.detectionRadius, w.bait, w.activityWindow, w.color])
      .toEqual([0.4, 0.36, 3.6, 3.4, 'insects', 'day', 0xa6936f]);
    expect(colourOf(bodyOf(YELLOWHAMMER))).toBe(0xe8c84a);
  });
});

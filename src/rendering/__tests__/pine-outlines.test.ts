import { describe, expect, it } from 'vitest';
import { Box3, ConeGeometry, Mesh, MeshStandardMaterial, Vector3, type Group } from 'three';
import { ANIMAL_MODEL_BASE, SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const CROSSBILL: SpeciesId = 'crossbill';
const COALTIT: SpeciesId = 'coaltit';
const CRESTEDTIT: SpeciesId = 'crestedtit';
const CAPERCAILLIE: SpeciesId = 'capercaillie';
const MARTEN: SpeciesId = 'pinemarten';
const BIRDS: SpeciesId[] = [CROSSBILL, COALTIT, CRESTEDTIT, CAPERCAILLIE];

const box = (o: Group | Mesh): Box3 => new Box3().setFromObject(o);
const build = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const meshes = (g: Group): Mesh[] => {
  const out: Mesh[] = [];
  g.traverse((o) => { if (o instanceof Mesh) out.push(o); });
  return out;
};
const colourOf = (m: Mesh): number => (m.material as MeshStandardMaterial).color.getHex();
/** The bird's body (its first mesh, the egg-ish sphere) or the marten's body capsule. */
const bodyOf = (id: SpeciesId): Mesh => meshes(build(id))[0];
/** The legs: the cylinders that touch the ground. */
const legsOf = (id: SpeciesId): Mesh[] =>
  meshes(build(id)).filter((m) => m.geometry.type === 'CylinderGeometry' && Math.abs(box(m).min.y) < 1e-5);
/** A bird's head: the sphere after the body and the two legs. */
const headOf = (id: SpeciesId): Mesh => meshes(build(id))[3];
/** The cones: a bird's beak first, then its crest when it has one. */
const conesOf = (id: SpeciesId): Mesh[] => meshes(build(id)).filter((m) => m.geometry instanceof ConeGeometry);
const beakOf = (id: SpeciesId): Mesh => conesOf(id)[0];
/** The tail: the one box mesh (none on the crested tit). */
const tailOf = (id: SpeciesId): Mesh | undefined => {
  const tails = meshes(build(id)).filter((m) => m.geometry.type === 'BoxGeometry');
  expect(tails.length, id).toBeLessThanOrEqual(1);
  return tails[0];
};
const tailPitch = (id: SpeciesId): number => tailOf(id)?.rotation.x ?? 0;
const tailWidth = (id: SpeciesId): number => {
  const t = tailOf(id);
  return t ? box(t).getSize(new Vector3()).x : 0;
};
const legHeight = (id: SpeciesId): number => box(legsOf(id)[0]).getSize(new Vector3()).y;
/** How far the head sphere's centre stands above the body sphere's centre. */
const headRise = (id: SpeciesId): number =>
  box(headOf(id)).getCenter(new Vector3()).y - box(bodyOf(id)).getCenter(new Vector3()).y;
const beakPitch = (id: SpeciesId): number => beakOf(id).rotation.x - Math.PI / 2;
const apart = (a: number, b: number): number => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.EPSILON);
const pine = (): SpeciesId[] => SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'pineforest');

describe('Pine Forest outlines', () => {
  it('WILDTRAILS-T37 the capercaillie fans a raised tail on a thick neck', () => {
    expect(tailPitch(CAPERCAILLIE)).toBeGreaterThanOrEqual(0.7);
    for (const id of [CROSSBILL, COALTIT, CRESTEDTIT]) {
      expect(tailWidth(CAPERCAILLIE), id).toBeGreaterThan(tailWidth(id));
    }
    // Compared per unit of size with the crested tit, which has no neck.
    const rise = (id: SpeciesId): number => headRise(id) / SPECIES[id].size;
    expect(rise(CAPERCAILLIE)).toBeGreaterThan(rise(CRESTEDTIT));
    expect(conesOf(CAPERCAILLIE).length, 'only its beak is a cone').toBe(1);
  });

  it('WILDTRAILS-T37 the crossbill sits low with its bill tipped down', () => {
    expect(beakPitch(CROSSBILL)).toBeGreaterThanOrEqual(0.2);
    expect(legsOf(CROSSBILL).length).toBe(2);
    expect(legsOf(COALTIT).length).toBe(2);
    expect(legHeight(CROSSBILL) / SPECIES[CROSSBILL].size).toBeLessThan(legHeight(COALTIT) / SPECIES[COALTIT].size);
  });

  it('WILDTRAILS-T37 only the crested tit wears a crest', () => {
    for (const id of BIRDS) {
      // The beak is the first cone: a crest would be a second one.
      const crest = conesOf(id).length - 1;
      expect(crest, `${id} crest meshes`).toBe(id === CRESTEDTIT ? 1 : 0);
    }
  });

  it('WILDTRAILS-T37 the pine marten is long and lithe', () => {
    const size = SPECIES[MARTEN].size;
    const bodyLength = box(bodyOf(MARTEN)).getSize(new Vector3()).z;
    expect(bodyLength / size).toBeGreaterThanOrEqual(ANIMAL_MODEL_BASE.bodyLengthR * 1.3);
    expect(legsOf(MARTEN).length).toBe(4);
    expect(legHeight(MARTEN) / size).toBeGreaterThanOrEqual(ANIMAL_MODEL_BASE.legHeightR);
  });

  it('WILDTRAILS-T37 the four pine forest birds have four different outlines', () => {
    const shape = (id: SpeciesId): { height: number; length: number; ratio: number; pitch: number; crest: boolean } => {
      const size = box(build(id)).getSize(new Vector3());
      return {
        height: size.y, length: size.z, ratio: size.z / size.y, pitch: tailPitch(id), crest: conesOf(id).length > 1,
      };
    };
    for (let i = 0; i < BIRDS.length; i++) {
      for (let j = i + 1; j < BIRDS.length; j++) {
        const a = shape(BIRDS[i]);
        const b = shape(BIRDS[j]);
        const gap = Math.max(apart(a.height, b.height), apart(a.length, b.length), apart(a.ratio, b.ratio));
        const differs = gap >= 0.15 || Math.abs(a.pitch - b.pitch) >= 0.4 || a.crest !== b.crest;
        expect(differs, `${BIRDS[i]} vs ${BIRDS[j]}`).toBe(true);
      }
    }
  });

  it('WILDTRAILS-T37 every pine forest model still stands on the ground', () => {
    expect(pine().length).toBe(5);
    for (const id of pine()) expect(box(build(id)).min.y, id).toBeCloseTo(0, 5);
  });

  it('WILDTRAILS-T37 every pine forest animal still draws over the world', () => {
    for (const id of pine()) {
      for (const m of meshes(build(id))) {
        expect(m.renderOrder, id).toBe(ENTITY_RENDER_ORDER);
        const mat = m.material as MeshStandardMaterial;
        expect(mat.transparent, id).toBe(false);
        expect(mat.opacity, id).toBe(1);
      }
    }
  });

  it('WILDTRAILS-T37 the pine forest animals catch as before', () => {
    const row = (id: SpeciesId): unknown[] => {
      const s = SPECIES[id];
      return [s.size, s.baseCatchRate, s.baseFleeSpeed, s.detectionRadius, s.bait, s.activityWindow, s.color];
    };
    expect(row(CROSSBILL)).toEqual([0.3, 0.55, 2.8, 2.6, 'seeds', 'day', 0xb5432e]);
    expect(row(COALTIT)).toEqual([0.24, 0.5, 3.2, 2.8, 'seeds', 'day', 0x5a5048]);
    expect(row(CRESTEDTIT)).toEqual([0.25, 0.42, 3.4, 3.0, 'insects', 'day', 0x8a7a5a]);
    expect(row(CAPERCAILLIE)).toEqual([0.52, 0.24, 3.8, 3.8, 'greens', 'day', 0x2c2c33]);
    expect(row(MARTEN)).toEqual([0.46, 0.18, 4.6, 4.4, 'greens', 'day', 0x6a4427]);
    expect(colourOf(bodyOf(CAPERCAILLIE))).toBe(0x2c2c33);
  });
});

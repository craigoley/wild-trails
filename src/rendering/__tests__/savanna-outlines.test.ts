import { describe, expect, it } from 'vitest';
import { Box3, ConeGeometry, Mesh, MeshStandardMaterial, Vector3, type Group } from 'three';
import { ANIMAL_MODEL_BASE, SPECIES, SPECIES_MODEL, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const QUADS: SpeciesId[] = ['lion', 'zebra', 'wildebeest', 'gazelle'];
const GRAZERS: SpeciesId[] = ['zebra', 'wildebeest', 'gazelle'];
const FIVE: SpeciesId[] = ['lion', 'zebra', 'wildebeest', 'gazelle', 'ostrich'];

const box = (o: Group | Mesh): Box3 => new Box3().setFromObject(o);
const build = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const meshes = (g: Group): Mesh[] => {
  const out: Mesh[] = [];
  g.traverse((o) => { if (o instanceof Mesh) out.push(o); });
  return out;
};
const outline = (id: SpeciesId): { height: number; length: number; minY: number } => {
  const b = box(build(id));
  const size = b.getSize(new Vector3());
  return { height: size.y, length: size.z, minY: b.min.y };
};
/** The four legs of a quadruped: the cylinders standing on the ground. */
const legsOf = (id: SpeciesId): Mesh[] =>
  meshes(build(id)).filter((m) => m.geometry.type === 'CylinderGeometry' && Math.abs(box(m).min.y) < 1e-5 && box(m).max.y < SPECIES[id].size * 2);
const legHeight = (id: SpeciesId): number => box(legsOf(id)[0]).getSize(new Vector3()).y;
const bodyLength = (id: SpeciesId): number =>
  box(meshes(build(id)).find((m) => m.geometry.type === 'CapsuleGeometry')!).getSize(new Vector3()).z;
const apart = (a: number, b: number): number => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.EPSILON);
const savanna = (): SpeciesId[] => SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'savanna');

describe('Savanna outlines', () => {
  it('WILDTRAILS-T36 the zebra, the wildebeest and the gazelle stand on long legs', () => {
    const ratio = (id: SpeciesId): number => legHeight(id) / SPECIES[id].size;
    for (const id of GRAZERS) {
      expect(legsOf(id).length, id).toBe(4);
      expect(ratio(id), id).toBeGreaterThanOrEqual(2 * ANIMAL_MODEL_BASE.legHeightR);
    }
    expect(ratio('gazelle')).toBeGreaterThan(ratio('zebra'));
    expect(ratio('gazelle')).toBeGreaterThan(ratio('wildebeest'));
  });

  it('WILDTRAILS-T36 the lion is long and low beside the grazers', () => {
    const legR = (id: SpeciesId): number => legHeight(id) / SPECIES[id].size;
    const lenR = (id: SpeciesId): number => bodyLength(id) / SPECIES[id].size;
    for (const id of GRAZERS) {
      expect(legR('lion'), id).toBeLessThan(legR(id));
      expect(lenR('lion'), id).toBeGreaterThan(lenR(id));
    }
    // Longer than the field mouse's default body, and lower on its legs than the grazers.
    expect(lenR('lion')).toBeGreaterThan(ANIMAL_MODEL_BASE.bodyLengthR);
    expect(legR('lion')).toBeGreaterThan(ANIMAL_MODEL_BASE.legHeightR);
  });

  it('WILDTRAILS-T36 the ostrich stands tall on a long neck', () => {
    const s = SPECIES.ostrich.size;
    const legs = meshes(build('ostrich')).filter((m) => m.geometry.type === 'CylinderGeometry' && Math.abs(box(m).min.y) < 1e-5 && box(m).max.y < s);
    expect(legs.length).toBe(2);
    const defaultStub = ANIMAL_MODEL_BASE.legHeightR * ANIMAL_MODEL_BASE.birdLegHeightR;
    for (const l of legs) expect(box(l).getSize(new Vector3()).y / s).toBeGreaterThanOrEqual(2 * defaultStub);

    // The head (the second sphere) stands higher above the body (the first) than on the same bird with no neck.
    const spheres = meshes(build('ostrich')).filter((m) => m.geometry.type === 'SphereGeometry');
    const headAbove = box(spheres[1]).max.y - box(spheres[0]).max.y;
    const noNeck = SPECIES_MODEL.ostrich.neckLengthR! * s;
    expect(SPECIES_MODEL.ostrich.neckLengthR).toBeGreaterThan(0);
    expect(headAbove).toBeGreaterThan(noNeck * 0.9 - 1e-9);
    // With the neck taken away the head would sit this far above the body: well under what the neck gives.
    const seat = (ANIMAL_MODEL_BASE.birdHeadLiftR * ANIMAL_MODEL_BASE.bodyRadiusR * ANIMAL_MODEL_BASE.birdBodyRadiusR * s);
    expect(headAbove).toBeGreaterThan(seat + noNeck * 0.5);

    // No crest: no accent-coloured cone beyond the beak.
    expect(SPECIES_MODEL.ostrich.crestHeightR).toBe(0);
    const accentCones = meshes(build('ostrich')).filter(
      (m) => m.geometry instanceof ConeGeometry && (m.material as MeshStandardMaterial).color.getHex() === SPECIES_MODEL.ostrich.accent,
    );
    expect(accentCones.length).toBe(1);
  });

  it('WILDTRAILS-T36 the four savanna quadrupeds have four different outlines', () => {
    const shape = (id: SpeciesId): { height: number; length: number; ratio: number } => {
      const o = outline(id);
      return { height: o.height, length: o.length, ratio: o.height / o.length };
    };
    for (let i = 0; i < QUADS.length; i++) {
      for (let j = i + 1; j < QUADS.length; j++) {
        const a = shape(QUADS[i]);
        const b = shape(QUADS[j]);
        expect(Math.max(apart(a.height, b.height), apart(a.length, b.length), apart(a.ratio, b.ratio)), `${QUADS[i]} vs ${QUADS[j]}`)
          .toBeGreaterThanOrEqual(0.15);
      }
    }
  });

  it('WILDTRAILS-T36 every savanna model still stands on the ground', () => {
    expect(savanna().length).toBe(7);
    for (const id of savanna()) expect(outline(id).minY, id).toBeCloseTo(0, 5);
  });

  it('WILDTRAILS-T36 every savanna animal still draws over the world', () => {
    for (const id of savanna()) {
      for (const m of meshes(build(id))) {
        expect(m.renderOrder, id).toBe(ENTITY_RENDER_ORDER);
        const mat = m.material as MeshStandardMaterial;
        expect(mat.transparent, id).toBe(false);
        expect(mat.opacity, id).toBe(1);
      }
    }
  });

  it('WILDTRAILS-T36 the savanna animals catch as before', () => {
    const catches: Record<string, Record<string, unknown>> = {
      lion: { size: 0.5, baseCatchRate: 0.16, baseFleeSpeed: 4.6, detectionRadius: 4.4, bait: 'meat', activityWindow: 'night' },
      zebra: { size: 0.55, baseCatchRate: 0.55, baseFleeSpeed: 4.2, detectionRadius: 3.4, bait: 'greens', activityWindow: 'day' },
      wildebeest: { size: 0.54, baseCatchRate: 0.46, baseFleeSpeed: 4.4, detectionRadius: 3.6, bait: 'greens', activityWindow: 'day' },
      gazelle: { size: 0.38, baseCatchRate: 0.4, baseFleeSpeed: 5.2, detectionRadius: 4.2, bait: 'greens', activityWindow: 'day' },
      ostrich: { size: 0.5, baseCatchRate: 0.44, baseFleeSpeed: 5.0, detectionRadius: 4.0, bait: 'seeds', activityWindow: 'day' },
    };
    for (const id of FIVE) {
      for (const [k, v] of Object.entries(catches[id])) expect((SPECIES[id] as unknown as Record<string, unknown>)[k], `${id}.${k}`).toBe(v);
    }
    for (const id of QUADS) expect(SPECIES_MODEL[id].kind, id).toBe('mouse');
    expect(SPECIES_MODEL.ostrich.kind).toBe('bird');
  });
});

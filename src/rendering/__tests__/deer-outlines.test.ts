import { describe, expect, it } from 'vitest';
import { Box3, Mesh, MeshStandardMaterial, Vector3, type Group } from 'three';
import { ANIMAL_MODEL_BASE, SPECIES, SPECIES_MODEL, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const DEER: SpeciesId[] = ['roedeer', 'reddeer'];
const HARES: SpeciesId[] = ['rabbit', 'mountainhare', 'jackrabbit', 'cottontail'];

const box = (o: Group | Mesh): Box3 => new Box3().setFromObject(o);
const build = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const meshes = (g: Group): Mesh[] => {
  const out: Mesh[] = [];
  g.traverse((o) => { if (o instanceof Mesh) out.push(o); });
  return out;
};
/** The four legs of a quadruped: the cylinders standing on the ground. */
const legsOf = (id: SpeciesId): Mesh[] =>
  meshes(build(id)).filter((m) => m.geometry.type === 'CylinderGeometry' && Math.abs(box(m).min.y) < 1e-5 && box(m).max.y < SPECIES[id].size * 2);
const legHeight = (id: SpeciesId): number => box(legsOf(id)[0]).getSize(new Vector3()).y;
const height = (id: SpeciesId): number => box(build(id)).getSize(new Vector3()).y;

describe('Deer outlines', () => {
  it('WILDTRAILS-T38 the roe deer and the red deer stand on long legs', () => {
    for (const id of DEER) {
      expect(legsOf(id).length, id).toBe(4);
      expect(legHeight(id) / SPECIES[id].size, id).toBeGreaterThanOrEqual(2 * ANIMAL_MODEL_BASE.legHeightR);
    }
  });

  it('WILDTRAILS-T38 the roe deer stands high above the low badger', () => {
    expect(SPECIES.roedeer.biome).toBe('woodland');
    expect(SPECIES.badger.biome).toBe('woodland');
    expect(height('roedeer')).toBeGreaterThanOrEqual(1.25 * height('badger'));
    expect(legHeight('roedeer')).toBeGreaterThanOrEqual(2 * legHeight('badger'));
  });

  it('WILDTRAILS-T38 both deer still stand on the ground', () => {
    for (const id of DEER) expect(box(build(id)).min.y, id).toBeCloseTo(0, 5);
  });

  it('WILDTRAILS-T38 both deer still draw over the world', () => {
    for (const id of DEER) {
      for (const m of meshes(build(id))) {
        expect(m.renderOrder, id).toBe(ENTITY_RENDER_ORDER);
        const mat = m.material as MeshStandardMaterial;
        expect(mat.transparent, id).toBe(false);
        expect(mat.opacity, id).toBe(1);
      }
    }
  });

  it('WILDTRAILS-T38 the deer catch as before', () => {
    const catches: Record<string, Record<string, unknown>> = {
      roedeer: { size: 0.7, baseCatchRate: 0.28, baseFleeSpeed: 4.6, detectionRadius: 4.4, bait: 'greens', activityWindow: 'dusk' },
      reddeer: { size: 0.62, baseCatchRate: 0.14, baseFleeSpeed: 4.6, detectionRadius: 4.5, bait: 'greens', activityWindow: 'day' },
    };
    for (const id of DEER) {
      for (const [k, v] of Object.entries(catches[id])) expect((SPECIES[id] as unknown as Record<string, unknown>)[k], `${id}.${k}`).toBe(v);
      expect(SPECIES_MODEL[id].kind, id).toBe('rabbit');
    }
  });

  it('WILDTRAILS-T38 the rabbits and hares keep their short legs', () => {
    for (const id of HARES) {
      expect(SPECIES_MODEL[id].kind, id).toBe('rabbit');
      expect(legsOf(id).length, id).toBe(4);
      expect(legHeight(id) / SPECIES[id].size, id).toBeCloseTo(ANIMAL_MODEL_BASE.legHeightR, 5);
    }
  });
});

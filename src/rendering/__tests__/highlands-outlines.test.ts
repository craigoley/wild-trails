import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, ConeGeometry, Mesh, Vector3, type Group } from 'three';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const BIRDS = ['ptarmigan', 'dotterel'] as const;
const HIGHLANDS = SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'highlands');
const modelOf = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const bounds = (object: Group | Mesh): Box3 => new Box3().setFromObject(object, true);

function meshes(model: Group): Mesh[] {
  const parts: Mesh[] = [];
  model.traverse((part) => { if (part instanceof Mesh) parts.push(part); });
  return parts;
}

/** The builder adds the two legs first; a neck, when set, is a third cylinder added later. */
function legHeight(id: SpeciesId): number {
  const legs = meshes(modelOf(id)).filter((part) => part.geometry.type === 'CylinderGeometry').slice(0, 2);
  expect(legs, id).toHaveLength(2);
  for (const leg of legs) expect(bounds(leg).min.y, id).toBeCloseTo(0, 6);
  return bounds(legs[0]).getSize(new Vector3()).y;
}

function outline(id: SpeciesId): { height: number; length: number; legs: number } {
  const { y: height, z: length } = bounds(modelOf(id)).getSize(new Vector3());
  return { height, length, legs: legHeight(id) };
}

describe('Highlands outlines', () => {
  it('WILDTRAILS-T39 the dotterel stands up on long plover legs', () => {
    const ptarmigan = outline('ptarmigan');
    const dotterel = outline('dotterel');
    const ptarmiganSize = SPECIES.ptarmigan.size;
    const dotterelSize = SPECIES.dotterel.size;
    expect(dotterel.legs / dotterelSize).toBeGreaterThanOrEqual(2 * (ptarmigan.legs / ptarmiganSize));
    expect(dotterel.height / dotterelSize).toBeGreaterThanOrEqual(1.15 * (ptarmigan.height / ptarmiganSize));
  });

  it('WILDTRAILS-T39 the ptarmigan sits low and round', () => {
    const plain = SPECIES.mallard; // a bird with no birdLegR setting
    const plainLegs = legHeight(plain.id) / plain.size;
    expect(legHeight('ptarmigan') / SPECIES.ptarmigan.size).toBeLessThan(plainLegs);

    const tail = meshes(modelOf('ptarmigan')).find((part) => part.geometry instanceof BoxGeometry);
    expect(tail, 'tail mesh').toBeDefined();
    tail!.geometry.computeBoundingBox();
    const { min, max } = tail!.geometry.boundingBox!;
    const tip = tail!.localToWorld(new Vector3(0, 0, min.z));
    const base = tail!.localToWorld(new Vector3(0, 0, max.z));
    expect(Math.abs(Math.atan2(tip.y - base.y, base.z - tip.z))).toBeLessThanOrEqual(0.05);
  });

  it('WILDTRAILS-T39 the highlands birds have no crest', () => {
    for (const id of BIRDS) {
      // The beak is the one cone left.
      expect(meshes(modelOf(id)).filter((part) => part.geometry instanceof ConeGeometry), id).toHaveLength(1);
    }
  });

  it('WILDTRAILS-T39 the two highlands birds have two different outlines', () => {
    const [a, b] = BIRDS.map((id) => outline(id));
    const ratioA = a.height / a.length;
    const ratioB = b.height / b.length;
    expect(Math.abs(ratioA - ratioB) / Math.max(ratioA, ratioB)).toBeGreaterThanOrEqual(0.15);
  });

  it('WILDTRAILS-T39 both highlands birds still stand on the ground', () => {
    for (const id of BIRDS) expect(bounds(modelOf(id)).min.y, id).toBeCloseTo(0, 6);
  });

  it('WILDTRAILS-T39 both highlands birds still draw over the world', () => {
    expect(HIGHLANDS).toEqual(expect.arrayContaining([...BIRDS]));
    for (const id of BIRDS) {
      const parts = meshes(modelOf(id));
      expect(parts.length, id).toBeGreaterThan(0);
      for (const part of parts) {
        expect(part.renderOrder, id).toBe(ENTITY_RENDER_ORDER);
        for (const material of [part.material].flat()) {
          expect(material, id).toMatchObject({ transparent: false, opacity: 1, depthTest: false });
        }
      }
    }
  });

  it('WILDTRAILS-T39 the highlands birds catch as before', () => {
    const before = {
      ptarmigan: [0.36, 0.5, 4.2, 4.0, 'greens', 'day'],
      dotterel: [0.3, 0.12, 3.8, 4.2, 'insects', 'day'],
    };
    for (const id of BIRDS) {
      const { size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow } = SPECIES[id];
      expect([size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow], id).toEqual(before[id]);
    }
  });
});

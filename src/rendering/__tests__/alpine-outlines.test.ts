import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, ConeGeometry, Mesh, SphereGeometry, Vector3, type Group } from 'three';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const BIRDS = ['snowbunting', 'meadowpipit', 'wheatear', 'goldenplover', 'ringouzel'] as const;
const ALPINE = SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'alpine');
const modelOf = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const bounds = (object: Group | Mesh): Box3 => new Box3().setFromObject(object, true);
const relativeGap = (a: number, b: number): number => Math.abs(a - b) / Math.max(a, b);

function meshes(model: Group): Mesh[] {
  const parts: Mesh[] = [];
  model.traverse((part) => { if (part instanceof Mesh) parts.push(part); });
  return parts;
}

function legHeight(id: SpeciesId): number {
  // The builder adds the two legs first; a neck, when set, is a third cylinder added later.
  const cylinders = meshes(modelOf(id)).filter((part) => part.geometry.type === 'CylinderGeometry');
  const legs = cylinders.slice(0, 2);
  expect(legs, id).toHaveLength(2);
  for (const leg of legs) expect(bounds(leg).min.y, id).toBeCloseTo(0, 6);
  const [left, right] = legs.map((leg) => bounds(leg).getSize(new Vector3()).y);
  expect(left, id).toBeCloseTo(right, 8);
  return left;
}

describe('Alpine outlines', () => {
  it('WILDTRAILS-T33 the golden plover stands tallest and the snow bunting sits low', () => {
    const plover = legHeight('goldenplover');
    for (const id of BIRDS) {
      if (id !== 'goldenplover') expect(plover, id).toBeGreaterThan(legHeight(id));
    }
    expect(legHeight('wheatear')).toBeGreaterThanOrEqual(2 * legHeight('snowbunting'));
  });

  it('WILDTRAILS-T33 the snow bunting has long wings and the pipit a long tail', () => {
    const bunting = meshes(modelOf('snowbunting'));
    const body = bunting[0];
    const wings = bunting.filter((part) => part.geometry instanceof SphereGeometry && part !== body
      && part.geometry.parameters.radius === 1);
    expect(wings).toHaveLength(2);
    for (const wing of wings) expect(bounds(wing).min.z).toBeLessThan(bounds(body).min.z);

    const tailRatio = (id: SpeciesId): number => {
      const parts = meshes(modelOf(id));
      const tail = parts.find((part) => part.geometry instanceof BoxGeometry);
      if (!tail) return 0;
      return bounds(tail).getSize(new Vector3()).z / bounds(parts[0]).getSize(new Vector3()).z;
    };
    const pipit = tailRatio('meadowpipit');
    expect(pipit).toBeGreaterThan(0);
    for (const id of BIRDS) {
      if (id !== 'meadowpipit') expect(pipit, id).toBeGreaterThan(tailRatio(id));
    }
  });

  it('WILDTRAILS-T33 the alpine birds have no crest', () => {
    for (const id of BIRDS) {
      const parts = meshes(modelOf(id));
      expect(parts.filter((part) => part.geometry instanceof ConeGeometry), id).toHaveLength(1);
    }
  });

  it('WILDTRAILS-T33 the five alpine birds have five different outlines', () => {
    const outlines = BIRDS.map((id) => {
      const model = modelOf(id);
      const { y: height, z: length } = bounds(model).getSize(new Vector3());
      return { id, height, length, legs: legHeight(id) };
    });
    for (const [i, a] of outlines.entries()) {
      for (const b of outlines.slice(i + 1)) {
        const sizeGap = Math.max(
          relativeGap(a.height, b.height),
          relativeGap(a.length, b.length),
          relativeGap(a.height / a.length, b.height / b.length),
        );
        expect(sizeGap >= 0.15 || relativeGap(a.legs, b.legs) >= 0.3, `${a.id} vs ${b.id}`).toBe(true);
      }
    }
  });

  it('WILDTRAILS-T33 every alpine model still stands on the ground', () => {
    expect(ALPINE.length).toBeGreaterThan(0);
    for (const id of ALPINE) expect(bounds(modelOf(id)).min.y, id).toBeCloseTo(0, 6);
  });

  it('WILDTRAILS-T33 every alpine animal still draws over the world', () => {
    for (const id of ALPINE) {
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

  it('WILDTRAILS-T33 the alpine birds catch as before', () => {
    const before = {
      snowbunting: [0.22, 0.5, 2.6, 2.0, 'seeds', 'day'],
      meadowpipit: [0.2, 0.4, 3.2, 2.8, 'insects', 'day'],
      wheatear: [0.22, 0.3, 3.6, 3.5, 'insects', 'day'],
      goldenplover: [0.3, 0.18, 4.0, 4.5, 'insects', 'day'],
      ringouzel: [0.3, 0.1, 4.4, 5.5, 'insects', 'day'],
    };
    for (const id of BIRDS) {
      const { size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow } = SPECIES[id];
      expect([size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow], id).toEqual(before[id]);
    }
  });
});

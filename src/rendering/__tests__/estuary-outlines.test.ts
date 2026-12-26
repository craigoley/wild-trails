import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, ConeGeometry, CylinderGeometry, Mesh, SphereGeometry, Vector3, type Group } from 'three';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const ESTUARY = SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'estuary');
const modelOf = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const bounds = (object: Group | Mesh): Box3 => new Box3().setFromObject(object, true);
const relativeGap = (a: number, b: number): number => Math.abs(a - b) / Math.max(a, b);

function meshes(model: Group): Mesh[] {
  const parts: Mesh[] = [];
  model.traverse((part) => { if (part instanceof Mesh) parts.push(part); });
  return parts;
}

function legHeight(model: Group, id: SpeciesId): number {
  // Legs sit to either side of the centerline, where the ducks' neck cylinders sit.
  const legs = meshes(model).filter((part) => part.geometry instanceof CylinderGeometry && part.position.x !== 0);
  expect(legs, id).toHaveLength(2);
  const [left, right] = legs.map((leg) => bounds(leg).getSize(new Vector3()).y);
  expect(left, id).toBeCloseTo(right, 8);
  return left;
}

function beakDirection(model: Group): Vector3 {
  // The beak is the front cone, ahead of any crest.
  const beak = meshes(model).find((part) => part.geometry instanceof ConeGeometry && part.position.z > 0)!;
  beak.geometry.computeBoundingBox();
  const { min, max } = beak.geometry.boundingBox!;
  const base = beak.localToWorld(new Vector3(0, min.y, 0));
  const tip = beak.localToWorld(new Vector3(0, max.y, 0));
  return tip.sub(base);
}

function headRise(model: Group): number {
  const spheres = meshes(model).filter((part) => part.geometry instanceof SphereGeometry);
  const body = spheres.find((part) => part.position.z === 0)!;
  const head = spheres.find((part) => part.position.z > 0)!;
  return head.position.y - body.position.y;
}

describe('Estuary outlines', () => {
  it('WILDTRAILS-T34 the godwit stands tallest with its bill turned up', () => {
    const godwit = modelOf('bartailedgodwit');
    const bill = beakDirection(godwit);
    expect(bill.y).toBeGreaterThan(1e-6);
    expect(bill.z).toBeGreaterThan(0);
    const tallest = legHeight(godwit, 'bartailedgodwit');
    for (const id of ESTUARY) {
      if (id !== 'bartailedgodwit') expect(tallest, id).toBeGreaterThan(legHeight(modelOf(id), id));
    }
  });

  it('WILDTRAILS-T34 the pintail holds up the longest neck of the three ducks', () => {
    const pintail = modelOf('pintail');
    const shelduckRise = headRise(modelOf('shelduck'));
    expect(headRise(pintail)).toBeGreaterThan(shelduckRise);
    expect(shelduckRise).toBeGreaterThan(headRise(modelOf('wigeon')));

    const parts = meshes(pintail);
    const body = parts.find((part) => part.geometry instanceof SphereGeometry && part.position.z === 0)!;
    const tail = parts.find((part) => part.geometry instanceof BoxGeometry);
    expect(tail, 'pintail tail mesh').toBeDefined();
    expect(bounds(tail!).min.z).toBeLessThan(bounds(body).min.z);
    expect(tail!.rotation.x).toBeGreaterThan(0);
  });

  it('WILDTRAILS-T34 the estuary birds have no crest', () => {
    for (const id of ESTUARY) {
      const cones = meshes(modelOf(id)).filter((part) => part.geometry instanceof ConeGeometry);
      expect(cones, id).toHaveLength(1); // The bill is the only cone.
    }
  });

  it('WILDTRAILS-T34 the seven estuary birds have seven different outlines', () => {
    expect(ESTUARY).toHaveLength(7);
    const outlines = ESTUARY.map((id) => {
      const model = modelOf(id);
      const { y: height, z: length } = bounds(model).getSize(new Vector3());
      const bill = beakDirection(model);
      return { id, height, length, leg: legHeight(model, id), pitch: Math.atan2(bill.y, bill.z) };
    });
    for (const [i, a] of outlines.entries()) {
      for (const b of outlines.slice(i + 1)) {
        const sizeGap = Math.max(
          relativeGap(a.height, b.height),
          relativeGap(a.length, b.length),
          relativeGap(a.height / a.length, b.height / b.length),
        );
        const legGap = relativeGap(a.leg, b.leg);
        const pitchGap = Math.abs(a.pitch - b.pitch);
        expect(sizeGap >= 0.15 || legGap >= 0.3 || pitchGap >= 0.3, `${a.id} vs ${b.id}`).toBe(true);
      }
    }
  });

  it('WILDTRAILS-T34 every estuary model still stands on the ground', () => {
    for (const id of ESTUARY) expect(bounds(modelOf(id)).min.y, id).toBeCloseTo(0, 6);
  });

  it('WILDTRAILS-T34 every estuary animal still draws over the world', () => {
    for (const id of ESTUARY) {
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

  it('WILDTRAILS-T34 the estuary birds catch as before', () => {
    // Size, catch rate, flee speed, detection radius, bait and activity window from origin/main.
    const before = {
      bartailedgodwit: [0.34, 0.34, 3.7, 3.6, 'shellfish', 'day'],
      greyplover: [0.3, 0.32, 3.8, 3.8, 'insects', 'day'],
      wigeon: [0.4, 0.42, 3.4, 3.4, 'greens', 'day'],
      pintail: [0.42, 0.28, 3.9, 4, 'seeds', 'day'],
      sanderling: [0.24, 0.4, 3.6, 3.2, 'insects', 'day'],
      shelduck: [0.44, 0.5, 3, 2.8, 'shellfish', 'day'],
      ringedplover: [0.26, 0.44, 3.5, 3.2, 'insects', 'day'],
    };
    const current = Object.fromEntries(ESTUARY.map((id) => {
      const { size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow } = SPECIES[id];
      return [id, [size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow]];
    }));
    expect(current).toEqual(before);
  });
});

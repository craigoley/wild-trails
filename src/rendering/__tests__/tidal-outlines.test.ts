import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, Color, ConeGeometry, Mesh, Vector3, type Group } from 'three';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const WADERS = ['dunlin', 'oystercatcher', 'redshank', 'avocet', 'knot'] as const;
const TIDAL = SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'tidal');
const modelOf = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const bounds = (object: Group | Mesh): Box3 => new Box3().setFromObject(object, true);
const relativeGap = (a: number, b: number): number => Math.abs(a - b) / Math.max(a, b);

function meshes(model: Group): Mesh[] {
  const parts: Mesh[] = [];
  model.traverse((part) => { if (part instanceof Mesh) parts.push(part); });
  return parts;
}

const legsOf = (id: SpeciesId): Mesh[] => meshes(modelOf(id)).filter((part) => part.geometry.type === 'CylinderGeometry');

function legHeight(id: SpeciesId): number {
  const legs = legsOf(id);
  expect(legs, id).toHaveLength(2);
  const [left, right] = legs.map((leg) => bounds(leg).getSize(new Vector3()).y);
  expect(left, id).toBeCloseTo(right, 8);
  return left;
}

function beakEnds(model: Group): { base: Vector3; tip: Vector3 } {
  // The builder adds the beak before any crest.
  const beak = meshes(model).find((part) => part.geometry instanceof ConeGeometry)!;
  beak.geometry.computeBoundingBox();
  const { min, max } = beak.geometry.boundingBox!;
  return {
    base: beak.localToWorld(new Vector3(0, min.y, 0)),
    tip: beak.localToWorld(new Vector3(0, max.y, 0)),
  };
}

describe('Tidal outlines', () => {
  it('WILDTRAILS-T30 the avocet and the redshank stand tallest on their legs', () => {
    const avocet = legHeight('avocet');
    const redshank = legHeight('redshank');
    for (const id of ['dunlin', 'knot'] as const) {
      expect(Math.min(avocet, redshank), id).toBeGreaterThanOrEqual(2 * legHeight(id));
    }
    for (const id of WADERS) {
      if (id !== 'avocet') expect(avocet, id).toBeGreaterThan(legHeight(id));
    }
    for (const leg of legsOf('redshank')) expect(leg.material).toMatchObject({ color: new Color(0xd64a3a) });
  });

  it("WILDTRAILS-T30 the avocet's bill turns up", () => {
    const avocet = beakEnds(modelOf('avocet'));
    const oystercatcher = beakEnds(modelOf('oystercatcher'));
    const dunlin = beakEnds(modelOf('dunlin'));
    expect(avocet.tip.y).toBeGreaterThan(avocet.base.y + 0.1);
    expect(oystercatcher.tip.y).toBeCloseTo(oystercatcher.base.y, 8);
    expect(dunlin.tip.y).toBeLessThan(dunlin.base.y);
    for (const { base, tip } of [avocet, oystercatcher, dunlin]) expect(tip.z).toBeGreaterThan(base.z);
  });

  it('WILDTRAILS-T30 the tidal waders have no crest', () => {
    for (const id of WADERS) {
      const parts = meshes(modelOf(id));
      expect(parts.filter((part) => part.geometry instanceof ConeGeometry), id).toHaveLength(1);
    }
  });

  it('WILDTRAILS-T30 the five tidal waders have five different outlines', () => {
    const outlines = WADERS.map((id) => {
      const model = modelOf(id);
      const { y: height, z: length } = bounds(model).getSize(new Vector3());
      const { base, tip } = beakEnds(model);
      const pitch = Math.atan2(tip.y - base.y, tip.z - base.z);
      return { id, height, length, pitch };
    });
    for (const [i, a] of outlines.entries()) {
      for (const b of outlines.slice(i + 1)) {
        const sizeGap = Math.max(
          relativeGap(a.height, b.height),
          relativeGap(a.length, b.length),
          relativeGap(a.height / a.length, b.height / b.length),
        );
        expect(sizeGap >= 0.15 || Math.abs(a.pitch - b.pitch) >= 0.3, `${a.id} vs ${b.id}`).toBe(true);
      }
    }
    const knot = meshes(modelOf('knot'));
    const tail = knot.find((part) => part.geometry instanceof BoxGeometry);
    expect(tail).toBeDefined();
    expect(tail!.rotation.x).toBe(0);
    const tailBounds = bounds(tail!);
    expect(tailBounds.min.z).toBeLessThan(bounds(knot[0]).min.z);
  });

  it('WILDTRAILS-T30 a bird with no outline settings builds as before', () => {
    const parts = meshes(modelOf('robin'));
    expect(parts.map((part) => part.geometry.type)).toEqual([
      'SphereGeometry', 'CylinderGeometry', 'CylinderGeometry', 'SphereGeometry', 'ConeGeometry', 'ConeGeometry',
    ]);
    // Resting mesh centers measured on origin/main.
    const centers = [
      [0, 0.38913, 0],
      [-0.10626, 0.06174, 0],
      [0.10626, 0.06174, 0],
      [0, 0.575085, 0.1461075],
      [0, 0.575085, 0.3246075],
      [0, 0.753585, 0.1461075],
    ];
    for (const [i, part] of parts.entries()) {
      expect(part.position.toArray()).toEqual(centers[i].map((coordinate) => expect.closeTo(coordinate, 8)));
    }
    expect(parts[4].rotation.x).toBe(Math.PI / 2);
    expect(parts[5].rotation.x).toBe(-0.5);
  });

  it('WILDTRAILS-T30 every tidal model still stands on the ground', () => {
    expect(TIDAL.length).toBeGreaterThan(0);
    for (const id of TIDAL) expect(bounds(modelOf(id)).min.y, id).toBeCloseTo(0, 6);
  });

  it('WILDTRAILS-T30 every tidal animal still draws over the world', () => {
    for (const id of TIDAL) {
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

  it('WILDTRAILS-T30 the tidal waders catch as before', () => {
    const before = {
      dunlin: [0.24, 0.5, 3.0, 2.8, 'insects', 'day'],
      oystercatcher: [0.36, 0.4, 3.4, 3.2, 'shellfish', 'day'],
      redshank: [0.3, 0.36, 3.6, 3.6, 'insects', 'day'],
      avocet: [0.36, 0.28, 3.8, 3.8, 'insects', 'day'],
      knot: [0.3, 0.2, 3.9, 4.0, 'shellfish', 'day'],
    };
    for (const id of WADERS) {
      const { size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow } = SPECIES[id];
      expect([size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow], id).toEqual(before[id]);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, ConeGeometry, Mesh, Vector3, type Group } from 'three';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';
import { buildAnimalModel, ENTITY_RENDER_ORDER } from '../models/builders';

const MOOR_BIRDS = ['twite', 'stonechat', 'redgrouse', 'curlew'] as const;
const MOOR = SPECIES_ORDER.filter((id) => SPECIES[id].biome === 'moor');
const modelOf = (id: SpeciesId): Group => buildAnimalModel(SPECIES[id]);
const bounds = (object: Group | Mesh): Box3 => new Box3().setFromObject(object, true);

function meshes(model: Group): Mesh[] {
  const parts: Mesh[] = [];
  model.traverse((part) => { if (part instanceof Mesh) parts.push(part); });
  return parts;
}

function legHeight(id: SpeciesId): number {
  const legs = meshes(modelOf(id)).filter((part) => part.geometry.type === 'CylinderGeometry');
  expect(legs, id).toHaveLength(2);
  return bounds(legs[0]).getSize(new Vector3()).y;
}

function tailEnds(model: Group): { tip: Vector3; base: Vector3 } {
  const tail = meshes(model).find((part) => part.geometry instanceof BoxGeometry);
  expect(tail, 'tail mesh').toBeDefined();
  tail!.geometry.computeBoundingBox();
  const { min, max } = tail!.geometry.boundingBox!;
  return {
    tip: tail!.localToWorld(new Vector3(0, 0, min.z)),
    base: tail!.localToWorld(new Vector3(0, 0, max.z)),
  };
}

describe('Moor outlines', () => {
  it('WILDTRAILS-T29 the curlew stands tallest and the grouse sits lowest', () => {
    const curlew = legHeight('curlew');
    const grouse = legHeight('redgrouse');
    for (const id of MOOR_BIRDS) {
      if (id !== 'curlew') expect(curlew, id).toBeGreaterThanOrEqual(2 * legHeight(id));
      if (id !== 'redgrouse') expect(grouse, id).toBeLessThan(legHeight(id));
    }
  });

  it("WILDTRAILS-T29 the curlew's bill curves down", () => {
    const [,,, head, beak] = meshes(modelOf('curlew'));
    const geometry = beak.geometry;
    expect(geometry).toBeInstanceOf(ConeGeometry);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const base = beak.localToWorld(new Vector3(0, min.y, 0));
    const tip = beak.localToWorld(new Vector3(0, max.y, 0));
    expect(bounds(head).containsPoint(base)).toBe(true);
    expect(tip.y).toBeLessThan(base.y - 0.1);
    expect(tip.z).toBeGreaterThan(bounds(head).max.z);
  });

  it("WILDTRAILS-T29 the stonechat cocks its tail and the twite trails its own", () => {
    const stonechat = modelOf('stonechat');
    const cocked = tailEnds(stonechat);
    const trailing = tailEnds(modelOf('twite'));
    const back = bounds(meshes(stonechat)[0]);
    expect(cocked.tip.y).toBeGreaterThan(back.max.y);
    expect(cocked.tip.z).toBeLessThan(back.min.z);
    expect(trailing.tip.y).toBeLessThanOrEqual(trailing.base.y);
    expect(trailing.tip.z).toBeLessThan(trailing.base.z);
    expect(trailing.tip.distanceTo(trailing.base)).toBeGreaterThan(cocked.tip.distanceTo(cocked.base));
  });

  it('WILDTRAILS-T29 the moor birds have no crest', () => {
    for (const id of MOOR_BIRDS) {
      const parts = meshes(modelOf(id));
      expect(parts, id).toHaveLength(6); // body, legs, head, beak and tail
      expect(parts.filter((part) => part.geometry instanceof ConeGeometry), id).toHaveLength(1);
    }
  });

  it('WILDTRAILS-T29 the four moor birds have four different outlines', () => {
    const outlines = MOOR_BIRDS.map((id) => {
      const model = modelOf(id);
      const size = bounds(model).getSize(new Vector3());
      const { tip, base } = tailEnds(model);
      return { id, ratio: size.y / size.z, pitch: Math.atan2(tip.y - base.y, base.z - tip.z) };
    });
    for (const [i, a] of outlines.entries()) {
      for (const b of outlines.slice(i + 1)) {
        const ratioGap = Math.abs(a.ratio - b.ratio) / Math.max(a.ratio, b.ratio);
        const pitchGap = Math.abs(a.pitch - b.pitch);
        expect(ratioGap >= 0.1 || pitchGap >= 0.3, `${a.id} vs ${b.id}`).toBe(true);
      }
    }
  });

  it('WILDTRAILS-T29 a bird with no outline settings builds as before', () => {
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

  it('WILDTRAILS-T29 every moor model still stands on the ground', () => {
    for (const id of MOOR) expect(bounds(modelOf(id)).min.y, id).toBeCloseTo(0, 6);
  });

  it('WILDTRAILS-T29 every moor animal still draws over the world', () => {
    for (const id of MOOR) {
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

  it('WILDTRAILS-T29 the moor birds catch as before', () => {
    const before = {
      twite: [0.28, 0.5, 2.8, 2.6, 'seeds', 'day'],
      stonechat: [0.26, 0.4, 3.4, 3, 'insects', 'day'],
      redgrouse: [0.4, 0.36, 3.6, 3.4, 'greens', 'day'],
      curlew: [0.42, 0.28, 3.9, 3.8, 'insects', 'day'],
    };
    for (const id of MOOR_BIRDS) {
      const { size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow } = SPECIES[id];
      expect([size, baseCatchRate, baseFleeSpeed, detectionRadius, bait, activityWindow], id).toEqual(before[id]);
    }
  });
});

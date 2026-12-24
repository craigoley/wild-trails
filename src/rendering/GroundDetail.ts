/**
 * What makes the open ground a place: soft patches of lighter and darker tone, tufts, pebbles and, in spring,
 * flowers. Built once for each unlocked biome, always the same (a hash, no randomness), and only to look at: it hides
 * nothing and is not cover. Everything keeps close to the ground's own colour, so that the animals stay easy to find.
 */

import { Color, ConeGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3, type BufferGeometry, type Group, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND_DETAIL, GROUND_ORDER, SEASONAL_DRESSING, SUPPLY_POSTS, SUPPLY_RENDER, WATER, type BiomeId, type Season } from '../utils/constants';
import type { Rect } from '../utils/math';
import { FlatCopies, softDisc, softLayer } from './groundLayers';

const TAU = Math.PI * 2;

/** The same number between 0 and 1 for the same two inputs. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

const PEBBLE_GREY = new Color(GROUND_DETAIL.pebble.color);

/** Is this spot in water, or under the supply post? */
function isTaken(x: number, z: number): boolean {
  return (
    WATER.some((w) => Math.hypot(x - w.x, z - w.y) < w.radius + GROUND_DETAIL.waterMargin) ||
    SUPPLY_POSTS.some((p) => Math.max(Math.abs(x - p.x), Math.abs(z - p.y)) < SUPPLY_RENDER.size)
  );
}

/** How far it is to the nearest water. */
export function toShore(x: number, z: number): number {
  return Math.min(...WATER.map((w) => Math.hypot(x - w.x, z - w.y) - w.radius));
}

/** Up to `count` spots spread over a biome, without the ones that are taken. */
export function detailSpots(bounds: Rect, count: number, salt: number): { x: number; z: number; size: number; turn: number }[] {
  const spots = [];
  for (let i = 0; i < count; i++) {
    const x = bounds.minX + hash(i + 1, salt) * (bounds.maxX - bounds.minX);
    const z = bounds.minY + hash(i + 1, salt + 1) * (bounds.maxY - bounds.minY);
    if (!isTaken(x, z)) spots.push({ x, z, size: hash(i + 1, salt + 2), turn: hash(i + 1, salt + 3) * TAU });
  }
  return spots;
}

/** Three blades that lean apart, as one shape. */
function tuftGeometry(): BufferGeometry {
  const { bladeRadius, bladeHeight, lean } = GROUND_DETAIL.tuft;
  const blades = [0, 1, 2].map((i) => {
    const blade = new ConeGeometry(bladeRadius, bladeHeight, 3);
    blade.translate(0, bladeHeight / 2, 0);
    blade.rotateZ(lean);
    blade.rotateY((i * TAU) / 3);
    return blade;
  });
  const merged = mergeGeometries(blades);
  for (const blade of blades) blade.dispose();
  return merged;
}

export class GroundDetail {
  private readonly tufts?: InstancedMesh;
  private readonly tuftMat = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  private readonly pebbleMat = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  private readonly flowers?: InstancedMesh;
  private readonly tuftCount: number = 0;

  constructor(group: Group, id: BiomeId, bounds: Rect) {
    const { patch, tuft, pebble, flower } = GROUND_DETAIL;
    const land = GROUND_DETAIL.land[id];
    const matrix = new Matrix4();
    const stretch = new Vector3();
    const put = (geometry: BufferGeometry, material: Material, spots: ReturnType<typeof detailSpots>, scale: (size: number) => number, flat = 1, y = 0): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, spots.length);
      spots.forEach(({ x, z, size, turn }, i) => {
        const s = scale(size);
        mesh.setMatrixAt(i, matrix.makeRotationY(turn).scale(stretch.set(s, s * flat, s)).setPosition(x, y, z));
      });
      group.add(mesh);
      return mesh;
    };

    // Patches: half of them lighter, half darker. They stay inside the biome, or they would cross its edge.
    const inner = { minX: bounds.minX + patch.maxRadius, maxX: bounds.maxX - patch.maxRadius, minY: bounds.minY + patch.maxRadius, maxY: bounds.maxY - patch.maxRadius };
    if (inner.minX < inner.maxX && inner.minY < inner.maxY) {
      for (const [color, opacity, salt] of [[patch.light, patch.lightOpacity, 10], [patch.dark, patch.darkOpacity, 20]] as const) {
        const spots = detailSpots(inner, patch.count, salt);
        const copies = new FlatCopies(softDisc(), softLayer(color, opacity), spots.length, GROUND_ORDER.patch, patch.y);
        spots.forEach(({ x, z, size, turn }, i) => {
          const r = Math.min(patch.minRadius + size * (patch.maxRadius - patch.minRadius), toShore(x, z)); // it would show through the water
          copies.lay(i, x, z, r, r * patch.squash, turn);
        });
        group.add(copies.mesh);
      }
    }

    if (land.tufts > 0) {
      const spots = detailSpots(bounds, land.tufts, 30);
      this.tufts = put(tuftGeometry(), this.tuftMat, spots, (size) => tuft.minScale + size * (1 - tuft.minScale));
      this.tuftCount = spots.length;
    }
    if (land.pebbles > 0) {
      put(new IcosahedronGeometry(1, 0), this.pebbleMat, detailSpots(bounds, land.pebbles, 40), (size) => pebble.minRadius + size * (pebble.maxRadius - pebble.minRadius), pebble.flat);
    }
    if (land.flowers > 0) {
      const spots = detailSpots(bounds, land.flowers, 50).flatMap((spot, group) =>
        Array.from({ length: flower.together }, (_, i) => ({
          ...spot,
          x: spot.x + (hash(group, i + 60) * 2 - 1) * flower.apart,
          z: spot.z + (hash(group, i + 70) * 2 - 1) * flower.apart,
          group,
        })),
      );
      this.flowers = put(new SphereGeometry(flower.radius, 5, 4), new MeshBasicMaterial(), spots, () => 1, 1, flower.height);
      const color = new Color();
      const { colors } = SEASONAL_DRESSING.bloom;
      spots.forEach(({ group: g }, i) => this.flowers!.setColorAt(i, color.setHex(colors[g % colors.length]).multiplyScalar(flower.shade)));
    }
  }

  /** Follow the ground: its colour now, and the season. */
  dress(ground: number, season: Season): void {
    this.tuftMat.color.setHex(ground).multiplyScalar(GROUND_DETAIL.tuft.shade[season]);
    this.pebbleMat.color.setHex(ground).lerp(PEBBLE_GREY, GROUND_DETAIL.pebble.grey);
    if (this.tufts) this.tufts.count = Math.round(this.tuftCount * GROUND_DETAIL.tuft.share[season]);
    if (this.flowers) this.flowers.visible = season === 'spring';
  }
}

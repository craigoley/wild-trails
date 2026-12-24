/**
 * See-through layers that lie on the ground: patches of tone, snow, footprints, water, fog and shadows.
 *
 * three draws every `transparent` material after every opaque one, and the player and the animals are opaque, so a
 * transparent plane on the ground is painted over them, whatever the depth settings say. Custom blending blends the same
 * way but keeps the layer in the opaque pass, where GROUND_ORDER puts it under them.
 */

import { CustomBlending, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, RingGeometry, type BufferGeometry, type Material } from 'three';
import { SOFT_DISC } from '../utils/constants';

export function groundLayer(color: number, opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color,
    opacity,
    blending: CustomBlending,
    blendSrcAlpha: OneFactor, // keep the canvas itself opaque
    blendDstAlpha: OneMinusSrcAlphaFactor,
    depthWrite: false,
  });
}

/** A flat disc of radius 1 that is whole in the middle and fades to nothing at its rim. For a `softLayer`. */
export function softDisc(): BufferGeometry {
  const { corners, rings } = SOFT_DISC;
  const disc = new RingGeometry(0, 1, corners, rings);
  disc.rotateX(-Math.PI / 2);
  const at = disc.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const inward = Math.max(0, 1 - Math.hypot(at.getX(i), at.getZ(i)));
    colors.push(1, 1, 1, inward * inward * (3 - 2 * inward)); // smooth at both ends, so no edge shows
  }
  disc.setAttribute('color', new Float32BufferAttribute(colors, 4));
  return disc;
}

/** A ground layer that takes its fade from the shape. */
export function softLayer(color: number, opacity: number): MeshBasicMaterial {
  const layer = groundLayer(color, opacity);
  layer.vertexColors = true;
  return layer;
}

/** Many copies of one flat shape. `lay` turns a copy, stretches it and puts it on the ground. */
export class FlatCopies {
  readonly mesh: InstancedMesh;
  private readonly matrix = new Matrix4();
  private readonly y: number;

  constructor(geometry: BufferGeometry, material: Material, count: number, order: number, y: number, moves = false) {
    this.y = y;
    this.mesh = new InstancedMesh(geometry, material, count);
    this.mesh.renderOrder = order;
    this.mesh.frustumCulled = !moves; // the bounds are measured once, so they are wrong for copies that move
    if (moves) this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, this.matrix);
  }

  /** The shape lies in the x/z plane. A width or length of 0 hides the copy. No allocation. */
  lay(index: number, x: number, z: number, width: number, length: number, turn = 0): void {
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const e = this.matrix.elements;
    e[0] = cos * width; e[1] = 0; e[2] = -sin * width; e[3] = 0;
    e[4] = 0; e[5] = 1; e[6] = 0; e[7] = 0;
    e[8] = sin * length; e[9] = 0; e[10] = cos * length; e[11] = 0;
    e[12] = x; e[13] = this.y; e[14] = z; e[15] = 1;
    this.mesh.setMatrixAt(index, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

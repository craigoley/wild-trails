/**
 * The net. A try used to be an animal that squashes on its own; now a net falls over it, rocks with each struggle, and then
 * either closes with a burst of sparks or tips over as the animal breaks out. All of it is read from the encounter, so
 * the picture can't disagree with the result. Built once, and nothing is allocated while the game runs.
 */

import { BufferAttribute, BufferGeometry, CylinderGeometry, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, TorusGeometry, type Scene } from 'three';
import type { Encounter } from '../game/Encounter';
import { CATCH, CATCH_NET } from '../utils/constants';
import { clamp } from '../utils/math';
import { ENTITY_RENDER_ORDER } from './models/builders';

export interface NetPose {
  /** Height of the rim over the ground, in world units. */
  y: number;
  /** How far the net leans over, radians. */
  tilt: number;
  scale: number;
  /** How far the sparks of a catch have flown, 0..1. 0 = no sparks. */
  sparks: number;
}

/** PURE. The net at this moment of a try. */
export function netPose(enc: Pick<Encounter, 'phase' | 'shakeIndex' | 'beatTimer' | 'caught'>, out: NetPose): NetPose {
  out.y = 0;
  out.tilt = 0;
  out.scale = 1;
  out.sparks = 0;
  if (enc.phase === 'shaking') {
    const t = clamp(1 - enc.beatTimer / CATCH.shakeBeatSec, 0, 1);
    const fall = enc.shakeIndex === 0 ? clamp(t / CATCH_NET.dropShare, 0, 1) : 1;
    out.y = CATCH_NET.dropHeight * (1 - fall * fall);
    const rock = enc.shakeIndex === 0 ? clamp((t - CATCH_NET.dropShare) / (1 - CATCH_NET.dropShare), 0, 1) : t;
    out.tilt = Math.sin(rock * Math.PI * 2) * CATCH_NET.rockRad;
  } else {
    const t = clamp(1 - enc.beatTimer / CATCH.resolveBeatSec, 0, 1);
    if (enc.caught) {
      out.scale = 1 - t * t;
      out.sparks = t;
    } else {
      out.y = Math.sin(t * Math.PI * 0.5) * CATCH_NET.tipLift;
      out.tilt = t * CATCH_NET.tipRad;
      out.scale = 1 - t * t * t;
    }
  }
  return out;
}

/** The bag: threads that run up from the rim to one point, and a few rounds that join them. Radius 1. */
function bagGeometry(): BufferGeometry {
  const { threads, rings, bagHeight } = CATCH_NET;
  const points: number[] = [];
  const at = (thread: number, ring: number): number[] => {
    const up = (ring / rings) * Math.PI * 0.5;
    const turn = (thread / threads) * Math.PI * 2;
    return [Math.cos(turn) * Math.cos(up), Math.sin(up) * bagHeight, Math.sin(turn) * Math.cos(up)];
  };
  for (let thread = 0; thread < threads; thread++) {
    for (let ring = 0; ring < rings; ring++) {
      points.push(...at(thread, ring), ...at(thread, ring + 1));
      if (ring > 0) points.push(...at(thread, ring), ...at(thread + 1, ring));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  return geometry;
}

export class CatchNet {
  private readonly net = new Group();
  private readonly sparks: InstancedMesh;
  private readonly matrix = new Matrix4();
  private readonly pose: NetPose = { y: 0, tilt: 0, scale: 1, sparks: 0 };

  constructor(scene: Scene) {
    const over = ENTITY_RENDER_ORDER + 1;
    const rim = new Mesh(new TorusGeometry(1, CATCH_NET.rimTube, 6, 28), new MeshBasicMaterial({ color: CATCH_NET.rimColor, depthTest: false }));
    rim.rotation.x = Math.PI / 2;
    const bag = new LineSegments(bagGeometry(), new LineBasicMaterial({ color: CATCH_NET.meshColor, depthTest: false }));
    const pole = new CylinderGeometry(CATCH_NET.handleRadius, CATCH_NET.handleRadius, CATCH_NET.handleLength, 5);
    pole.translate(0, CATCH_NET.handleLength / 2, 0);
    pole.rotateZ(-Math.PI / 2 + CATCH_NET.handleTiltRad);
    pole.translate(1, 0, 0);
    const handle = new Mesh(pole, new MeshBasicMaterial({ color: CATCH_NET.handleColor, depthTest: false }));
    for (const part of [handle, bag, rim]) {
      part.renderOrder = over;
      this.net.add(part);
    }
    this.net.visible = false;

    this.sparks = new InstancedMesh(new OctahedronGeometry(CATCH_NET.sparkSize), new MeshBasicMaterial({ color: CATCH_NET.sparkColor, depthTest: false }), CATCH_NET.sparks);
    this.sparks.renderOrder = over;
    this.sparks.frustumCulled = false; // they fly out of the bounds that are measured once
    this.sparks.visible = false;
    scene.add(this.net, this.sparks);
  }

  /** Put the net over the animal at (x, z), with its handle towards the player. `radius` is the animal's size. */
  update(enc: Encounter | null, x: number, z: number, radius: number, playerX: number, playerZ: number): void {
    this.net.visible = enc !== null;
    this.sparks.visible = false;
    if (!enc) return;
    const pose = netPose(enc, this.pose);
    const size = Math.max(CATCH_NET.minRadius, radius * CATCH_NET.margin);
    this.net.position.set(x, pose.y, z);
    this.net.rotation.set(0, Math.atan2(-(playerZ - z), playerX - x), pose.tilt);
    this.net.scale.setScalar(size * pose.scale);
    if (pose.sparks === 0) return;
    this.sparks.visible = true;
    for (let i = 0; i < CATCH_NET.sparks; i++) {
      const turn = (i / CATCH_NET.sparks) * Math.PI * 2;
      const reach = pose.sparks * CATCH_NET.sparkReach * (i % 2 === 0 ? 1 : CATCH_NET.sparkShortReach);
      const s = 1 - pose.sparks;
      this.matrix.makeScale(s, s, s).setPosition(x + Math.cos(turn) * reach, Math.sin(pose.sparks * Math.PI) * CATCH_NET.sparkHeight * (i % 3 === 0 ? 1 : CATCH_NET.sparkLowHeight), z + Math.sin(turn) * reach);
      this.sparks.setMatrixAt(i, this.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
  }
}

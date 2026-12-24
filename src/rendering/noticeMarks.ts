/**
 * The "!" over an animal that has noticed the player: amber while it only looks up, red once it runs. It is the warning
 * that lets a player slow down in time. A fixed pool, one mark for each place in the animal pool, built once.
 */

import { BackSide, Box3, CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, type Object3D, type Scene } from 'three';
import type { Animal } from '../game/Animal';
import { CATCH_FX, PALETTE, SPAWN } from '../utils/constants';
import { ENTITY_RENDER_ORDER } from './models/builders';

export type Notice = 'none' | 'wary' | 'flee';

/** What an animal shows. The one that is settling beside a patient player shows its filling ring instead. */
export function noticeOf(animal: Pick<Animal, 'active' | 'aiState' | 'wary'>, settling: boolean): Notice {
  if (!animal.active) return 'none';
  if (animal.aiState === 'flee') return 'flee';
  return animal.wary && !settling ? 'wary' : 'none';
}

/** The top of a model over the ground, measured once when it is built. */
export function modelTop(model: Object3D): number {
  return new Box3().setFromObject(model).max.y;
}

export class NoticeMarks {
  private readonly marks: Group[] = [];
  private readonly fills: Mesh[][] = [];
  private readonly wary = new MeshBasicMaterial({ color: PALETTE.noticeWary, depthTest: false });
  private readonly flee = new MeshBasicMaterial({ color: PALETTE.noticeFlee, depthTest: false });

  constructor(scene: Scene) {
    const size = CATCH_FX.noticeSize;
    const stroke = new CylinderGeometry(size * CATCH_FX.noticeStrokeTop, size * CATCH_FX.noticeStrokeFoot, size, CATCH_FX.noticeSides);
    const dot = new SphereGeometry(size * CATCH_FX.noticeDot, CATCH_FX.noticeSides, CATCH_FX.noticeSides);
    const rim = new MeshBasicMaterial({ color: PALETTE.noticeRim, side: BackSide, depthTest: false });
    for (let i = 0; i < SPAWN.maxAnimals; i++) {
      const mark = new Group();
      const fills: Mesh[] = [];
      for (const [geometry, y] of [[stroke, size * CATCH_FX.noticeStrokeLift], [dot, 0]] as const) {
        const edge = new Mesh(geometry, rim);
        edge.scale.setScalar(CATCH_FX.noticeRim);
        const fill = new Mesh(geometry, this.wary);
        edge.position.y = fill.position.y = y;
        edge.renderOrder = ENTITY_RENDER_ORDER + 1; // over the cast, under its own fill
        fill.renderOrder = ENTITY_RENDER_ORDER + 2;
        mark.add(edge, fill);
        fills.push(fill);
      }
      mark.visible = false;
      this.marks.push(mark);
      this.fills.push(fills);
      scene.add(mark);
    }
  }

  /** Show the mark of one animal at a place over the ground. No allocation. */
  set(index: number, notice: Notice, x: number, y: number, z: number): void {
    const mark = this.marks[index];
    mark.visible = notice !== 'none';
    if (!mark.visible) return;
    mark.position.set(x, y, z);
    const material = notice === 'flee' ? this.flee : this.wary;
    for (const fill of this.fills[index]) fill.material = material;
  }
}

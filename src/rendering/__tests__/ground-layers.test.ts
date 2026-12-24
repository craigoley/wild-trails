import { describe, expect, it } from 'vitest';
import { Color, Mesh, MeshBasicMaterial, Scene, type Material } from 'three';
import { createWorld } from '../../game/World';
import { BIOME_RENDER, BIOMES, GROUND_DETAIL, PALETTE, SPECIES, WATER, WATER_RENDER } from '../../utils/constants';
import { detailSpots, toShore } from '../GroundDetail';
import { softDisc, softLayer } from '../groundLayers';
import { buildAnimalModel } from '../models/builders';
import { WorldRenderer } from '../WorldRenderer';

/** Every flat, see-through sheet of the world, with the fog over the lands that are still locked. */
function layers(scene: Scene): Mesh<never, MeshBasicMaterial>[] {
  const out: Mesh<never, MeshBasicMaterial>[] = [];
  scene.traverse((o) => {
    if (o instanceof Mesh && o.material instanceof MeshBasicMaterial && o.material.opacity < 1 && o.material.color.getHex() !== PALETTE.boundary) out.push(o as never);
  });
  return out;
}
const world = (): { scene: Scene; renderer: WorldRenderer } => {
  const scene = new Scene();
  return { scene, renderer: new WorldRenderer(scene, createWorld()) };
};

describe('Ground layers', () => {
  it('WILDTRAILS-T10 every see-through ground layer is drawn before the cast', () => {
    const all = layers(world().scene);
    let cast = Infinity;
    buildAnimalModel(SPECIES.rabbit).traverse((o) => { if (o instanceof Mesh) cast = Math.min(cast, o.renderOrder); });
    expect(all.length).toBeGreaterThan(WATER.length);
    for (const layer of all) {
      expect((layer.material as Material).transparent).toBe(false); // the same pass as the cast, so renderOrder decides
      expect(layer.renderOrder).toBeGreaterThan(0);
      expect(layer.renderOrder).toBeLessThan(cast);
    }
  });

  it('WILDTRAILS-T10 water and fog keep their colour and opacity', () => {
    const look = (color: number) => layers(world().scene).filter((m) => m.material.color.getHex() === color).map((m) => m.material.opacity);
    expect(look(WATER_RENDER.color)).toEqual(WATER.map(() => WATER_RENDER.opacity));
    expect(new Set(look(PALETTE.fog))).toEqual(new Set([BIOME_RENDER.fogOpacity]));
  });

  it('the unlit layers darken with the light, and come back to their own colour by day', () => {
    const { scene, renderer } = world();
    const water = layers(scene).find((m) => m.material.color.getHex() === WATER_RENDER.color)!;
    renderer.setDaylight({ r: 0.5, g: 0.5, b: 0.5 });
    expect(water.material.color.r).toBeCloseTo(new Color(WATER_RENDER.color).r / 2);
    renderer.setDaylight({ r: 1, g: 1, b: 1 });
    expect(water.material.color.getHex()).toBe(WATER_RENDER.color);
  });
});

describe('Ground detail', () => {
  it('stands on its own land, out of the water, and is the same every time', () => {
    const { bounds } = BIOMES.wetland;
    const spots = detailSpots(bounds, 300, 1);
    expect(spots.length).toBeGreaterThan(200);
    expect(detailSpots(bounds, 300, 1)).toEqual(spots);
    for (const { x, z } of spots) {
      expect(x >= bounds.minX && x <= bounds.maxX && z >= bounds.minY && z <= bounds.maxY).toBe(true);
      for (const w of WATER) expect(Math.hypot(x - w.x, z - w.y)).toBeGreaterThanOrEqual(w.radius + GROUND_DETAIL.waterMargin);
    }
  });
});

describe('Soft shapes on the ground', () => {
  it('a soft disc is whole in the middle and gone at the rim', () => {
    const disc = softDisc();
    const at = disc.getAttribute('position');
    const color = disc.getAttribute('color');
    for (let i = 0; i < at.count; i++) {
      const out = Math.hypot(at.getX(i), at.getZ(i));
      if (out < 0.001) expect(color.getW(i)).toBeCloseTo(1);
      if (out > 0.999) expect(color.getW(i)).toBeCloseTo(0);
    }
    expect(softLayer(0, 0.5).transparent).toBe(false); // still under the cast
  });

  it('a patch knows how far the water is', () => {
    const [pond] = WATER;
    expect(toShore(pond.x, pond.y)).toBeLessThan(0);
  });
});

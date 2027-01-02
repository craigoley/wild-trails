/**
 * The finite biome world — PURE TypeScript, ZERO three.js / DOM imports, fully
 * Node-testable. Holds the biome GRAPH (nodes = biomes, edges = adjacency) and
 * the player-containment helpers the sim and the renderers read.
 *
 * All biome geometry, names and adjacency live in `utils/constants.ts`; this
 * module is the behaviour over that data. The starting Meadow is unlocked; the
 * other biomes are present in the graph but locked (no unlock MECHANISM yet —
 * missions land in a later PR; this is just the state + shape so the
 * locked-but-visible rendering and the containment clamp have something real to
 * read).
 */

import {
  BIOMES,
  BIOME_ORDER,
  HIDING_SPOTS,
  OPEN_BIOME_COVER_MAX,
  SUPPLY_POSTS,
  SUPPLY_EXIT_MARGIN,
  TARGET_CHIP,
  ISO_YAW,
  WATER,
  type BiomeDef,
  type BiomeId,
  type HidingSpotDef,
  type SupplyPostDef,
  type WaterDef,
} from '../utils/constants';
import { clamp, rectContains, type Rect, type Vec2 } from '../utils/math';

export type { BiomeId } from '../utils/constants';

/** Per-biome runtime state: its static definition plus the (mutable-in-a-later-
 *  PR) unlocked flag. */
export interface BiomeRuntime {
  def: BiomeDef;
  unlocked: boolean;
}

export interface World {
  biomes: Record<BiomeId, BiomeRuntime>;
  /** Deterministic iteration order (mirrors BIOME_ORDER). */
  order: readonly BiomeId[];
  /**
   * The UNLOCKED biome rects, each tagged with which sides are "open" (shared
   * with another unlocked rect). The player clamp confines to the UNION of these
   * (not their bounding box) so a non-rectangular unlocked region — e.g. the
   * L-shape of Meadow+Woodland+Wetland — doesn't over-permit the empty corner.
   * Rebuilt by `recomputeUnlockedBounds` on unlock ONLY; the per-step clamp
   * iterates this ≤4-element list with local primitives (zero allocation).
   */
  unlockedRects: UnlockedRect[];
  /** Cover props (tall grass). A player within a spot's radius is "in cover"
   *  (PR #6 stealth). Static DATA from constants. */
  hidingSpots: readonly HidingSpotDef[];
  /** WATER regions (slice W). The player can't enter them; animals can; the frog
   *  flees into them out of the hand net's reach. Static DATA from constants. */
  water: readonly WaterDef[];
}

/**
 * An unlocked biome rect plus its OPEN sides. A side is open when another
 * unlocked rect shares that full edge; the clamp does NOT inset open sides, so
 * adjacent inset-rects meet exactly at the seam → the union is seamless (no
 * internal wall at a shared border). Closed sides (a locked neighbour or the
 * world edge) are inset by the player radius as before.
 */
export interface UnlockedRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  openMinX: boolean;
  openMaxX: boolean;
  openMinY: boolean;
  openMaxY: boolean;
}

/** Do two axis-aligned ranges overlap with positive length (a shared segment, not
 *  just a touching point)? */
function rangesOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  return a1 < b2 && b1 < a2;
}

/**
 * Build the unlocked-rect list with each rect's OPEN sides. A side is open when
 * SOME OTHER unlocked rect shares that full edge (its opposing edge is collinear
 * and the perpendicular ranges overlap).
 *
 * ASSUMPTION: biome cells are axis-aligned and adjacency is FULL-EDGE (equal-size
 * grid cells), so "ranges overlap" === "shares the whole side". This holds for the
 * biome graph today. If off-grid / partial-overlap biomes ever land, a partial
 * shared edge would be wrongly marked fully open (over-permit) — revisit here.
 */
function computeUnlockedRects(world: Pick<World, 'biomes' | 'order'>): UnlockedRect[] {
  const open: { id: BiomeId; r: Rect }[] = [];
  for (const id of world.order) {
    if (world.biomes[id].unlocked) open.push({ id, r: world.biomes[id].def.bounds });
  }
  // Defensive: never a zero-sized world — fall back to the Meadow, all sides closed.
  if (open.length === 0) {
    const r = world.biomes.meadow.def.bounds;
    open.push({ id: 'meadow', r });
  }

  return open.map(({ r }) => {
    let openMinX = false;
    let openMaxX = false;
    let openMinY = false;
    let openMaxY = false;
    for (const other of open) {
      if (other.r === r) continue;
      const o = other.r;
      // A vertical seam (shared x edge) needs overlapping y-ranges; horizontal vice versa.
      if (o.maxX === r.minX && rangesOverlap(r.minY, r.maxY, o.minY, o.maxY)) openMinX = true;
      if (o.minX === r.maxX && rangesOverlap(r.minY, r.maxY, o.minY, o.maxY)) openMaxX = true;
      if (o.maxY === r.minY && rangesOverlap(r.minX, r.maxX, o.minX, o.maxX)) openMinY = true;
      if (o.minY === r.maxY && rangesOverlap(r.minX, r.maxX, o.minX, o.maxX)) openMaxY = true;
    }
    return { minX: r.minX, minY: r.minY, maxX: r.maxX, maxY: r.maxY, openMinX, openMaxX, openMinY, openMaxY };
  });
}

/** Recompute the cached unlocked-rect list (call after flipping any unlock flag).
 *  Rebuilt on UNLOCK only — never per frame — so the small alloc here is fine. */
export function recomputeUnlockedBounds(world: World): void {
  world.unlockedRects = computeUnlockedRects(world);
}

/** Build a fresh world from the static biome graph. */
export function createWorld(): World {
  const biomes = {} as Record<BiomeId, BiomeRuntime>;
  for (const id of BIOME_ORDER) {
    biomes[id] = { def: BIOMES[id], unlocked: BIOMES[id].unlocked };
  }
  const world: World = {
    biomes,
    order: BIOME_ORDER,
    unlockedRects: [],
    hidingSpots: HIDING_SPOTS,
    water: WATER,
  };
  recomputeUnlockedBounds(world);
  return world;
}

/**
 * Is (x, y) inside any hiding spot (cover)? Boundary is INCLUSIVE — a point
 * exactly `radius` from a spot's centre counts as in cover (pinned in a test).
 */
export function isInCover(world: World, x: number, y: number): boolean {
  for (const s of world.hidingSpots) {
    if (Math.hypot(x - s.x, y - s.y) <= s.radius) return true;
  }
  return false;
}

/**
 * Is (x, y) within a WATER region, inflated by `margin` (slice W)? With margin =
 * PLAYER.radius this is the player-barrier test (the body can't overlap water); with
 * margin = 0 it's the point test (an animal's `inWater` flag). Pure.
 */
export function isInWater(world: World, x: number, y: number, margin = 0): boolean {
  for (const w of world.water) {
    if (Math.hypot(x - w.x, y - w.y) < w.radius + margin) return true;
  }
  return false;
}

/** The water region nearest (x, y), or null if there is none (slice W) — the frog
 *  steers toward its centre when fleeing. Pure. */
export function nearestWater(world: World, x: number, y: number): WaterDef | null {
  let best: WaterDef | null = null;
  let bestD = Infinity;
  for (const w of world.water) {
    const d = (x - w.x) * (x - w.x) + (y - w.y) * (y - w.y);
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best;
}

/**
 * The player WATER barrier (slice W) — resolve a move from (fromX,fromY) to a desired,
 * already-biome-clamped (toX,toY) so the player never enters water, SLIDING along the
 * shore instead of sticking: take the full move if it's clear, else move on the X axis
 * only, else the Y axis only, else stay put. Axis-separated → glides along the edge.
 * (Applied AFTER clampToUnlocked; animals are NOT subject to it — only the player.)
 */
export function resolveWaterSlide(
  world: World,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  margin: number,
  out: Vec2,
): Vec2 {
  if (!isInWater(world, toX, toY, margin)) {
    out.x = toX;
    out.y = toY;
  } else if (!isInWater(world, toX, fromY, margin)) {
    out.x = toX; // slide along the X-edge
    out.y = fromY;
  } else if (!isInWater(world, fromX, toY, margin)) {
    out.x = fromX; // slide along the Y-edge
    out.y = toY;
  } else {
    out.x = fromX; // fully blocked — stay (no stick)
    out.y = fromY;
  }
  return out;
}

/**
 * How much FIXED cover a biome has — the count of its baseline hiding spots
 * (Nets & Gear slice C). The "openness" property: a LOWER density = a more open
 * biome. Highlands is the openest (fewest spots) — the queryable hook the throwing
 * net (B1) keys off ("on open ground, range beats stealth"). Pure (reads the world's
 * hiding spots); never mutates.
 */
export function biomeCoverDensity(world: World, biome: BiomeId): number {
  let n = 0;
  for (const s of world.hidingSpots) if (s.biome === biome) n++;
  return n;
}

/**
 * Is a biome "OPEN" (slice B1) — the throwing net's condition? Derived from the STATIC
 * HIDING_SPOTS density (no live world needed, so the catch gate stays cheap): a biome at
 * or below OPEN_BIOME_COVER_MAX fixed spots is open. The Highlands (2 spots, #53) is open;
 * the others (3) are not. Pure.
 */
export function isOpenBiome(biome: BiomeId): boolean {
  let n = 0;
  for (const s of HIDING_SPOTS) if (s.biome === biome) n++;
  return n <= OPEN_BIOME_COVER_MAX;
}

/** Which biome's Field Supply post the player is standing in (within its zone), or
 *  null. A post only counts once its biome is UNLOCKED (it doesn't exist before).
 *  A proximity zone, not a wall — no collision (§12 1b-revise). Pure. */
export function supplyPostAt(world: World, x: number, y: number): BiomeId | null {
  for (const p of SUPPLY_POSTS) {
    if (!world.biomes[p.biome].unlocked) continue;
    if (Math.hypot(x - p.x, y - p.y) <= p.radius) return p.biome;
  }
  return null;
}

/** Where the player lands when they close the Field Supply: OUT the door (−y, the
 *  way they came in), just past the zone edge — so they're no longer in the zone
 *  (the open-on-entry check can't re-fire). The caller clamps this to the unlocked
 *  region for final validity. Pure (§12 1b interaction). */
export function supplyExitPosition(post: SupplyPostDef): Vec2 {
  return { x: post.x, y: post.y - (post.radius + SUPPLY_EXIT_MARGIN) };
}

/** Is the biome enterable? */
export function isUnlocked(world: World, id: BiomeId): boolean {
  return world.biomes[id].unlocked;
}

/**
 * Unlock a biome (a mission reward, Plan #8): flip its flag and recompute the
 * cached unlocked rects so `clampToUnlocked` immediately permits the new region.
 * A no-op if already unlocked. Returns whether it changed (so the caller can fire
 * fx once).
 */
export function unlockBiome(world: World, id: BiomeId): boolean {
  if (world.biomes[id].unlocked) return false;
  world.biomes[id].unlocked = true;
  recomputeUnlockedBounds(world);
  return true;
}

/** Is (x, y) inside the given biome's footprint? */
export function isInsideBiome(world: World, id: BiomeId, x: number, y: number): boolean {
  return rectContains(world.biomes[id].def.bounds, x, y);
}

/** Which biome contains (x, y), or null if the point is outside every biome.
 *  Biomes don't overlap, so the first match (in graph order) is the only one. */
export function currentBiome(world: World, x: number, y: number): BiomeId | null {
  for (const id of world.order) {
    if (rectContains(world.biomes[id].def.bounds, x, y)) return id;
  }
  return null;
}

/** Is (x, y) inside this rect's inset bounds? Open (shared) sides aren't inset, so
 *  a point on a seam is INSIDE both neighbours. Edges are INCLUSIVE (a point
 *  exactly on an inset edge counts as inside). Zero allocation. */
function insetContains(r: UnlockedRect, m: number, x: number, y: number): boolean {
  const loX = r.openMinX ? r.minX : r.minX + m;
  const hiX = r.openMaxX ? r.maxX : r.maxX - m;
  const loY = r.openMinY ? r.minY : r.minY + m;
  const hiY = r.openMaxY ? r.maxY : r.maxY - m;
  return x >= loX && x <= hiX && y >= loY && y <= hiY;
}

/**
 * Clamp (x, y) into the UNLOCKED region — the UNION of unlocked biome rects, each
 * inset by `margin` (the player's radius) on its CLOSED sides only (open/seam
 * sides aren't inset, so the player crosses a shared border freely). Writes into
 * `out` and returns it — iterates the ≤4 cached rects with local primitives, no
 * allocation, safe every sim step.
 *
 * Confining to the union (not its bounding box) is the fix for the L-shaped
 * unlock: the empty diagonal corner is inside NO unlocked rect, so it's denied.
 * A point inside any inset rect is returned unchanged; otherwise it's clamped to
 * the NEAREST point on the union.
 */
export function clampToUnlocked(
  world: World,
  x: number,
  y: number,
  margin: number,
  out: Vec2,
): Vec2 {
  const rects = world.unlockedRects;
  let bestX = x;
  let bestY = y;
  let bestD = Infinity;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const loX = r.openMinX ? r.minX : r.minX + margin;
    const hiX = r.openMaxX ? r.maxX : r.maxX - margin;
    const loY = r.openMinY ? r.minY : r.minY + margin;
    const hiY = r.openMaxY ? r.maxY : r.maxY - margin;
    const cx = x < loX ? loX : x > hiX ? hiX : x;
    const cy = y < loY ? loY : y > hiY ? hiY : y;
    if (cx === x && cy === y) {
      out.x = x; // inside this rect (incl. seams) — unchanged
      out.y = y;
      return out;
    }
    const dx = x - cx;
    const dy = y - cy;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      bestX = cx;
      bestY = cy;
    }
  }
  out.x = bestX;
  out.y = bestY;
  return out;
}

/**
 * Clamp (x, y) into a SINGLE biome's footprint, inset by `margin`. Used to keep
 * a roaming animal inside its home biome (animals stay in their biome; the
 * player's clamp is the unlocked-region one above). Writes into `out`, no alloc.
 */
export function clampToBiome(
  world: World,
  id: BiomeId,
  x: number,
  y: number,
  margin: number,
  out: Vec2,
): Vec2 {
  const r = world.biomes[id].def.bounds;
  out.x = clamp(x, r.minX + margin, r.maxX - margin);
  out.y = clamp(y, r.minY + margin, r.maxY - margin);
  return out;
}

/** Would (x, y) be moved by `clampToUnlocked` — i.e. is the point at/over the
 *  unlocked boundary? DIAGNOSTIC (the ?debug readout); not read by the sim. Uses
 *  the SAME per-rect containment as the clamp, so the readout never lies. */
export function clampActive(world: World, x: number, y: number, margin: number): boolean {
  const rects = world.unlockedRects;
  for (let i = 0; i < rects.length; i++) {
    if (insetContains(rects[i], margin, x, y)) return false; // inside → not moved
  }
  return true;
}

/** The line segment two biome rects share, or null if they don't touch on an
 *  edge. Used by the renderer to place a boundary wall between the unlocked
 *  region and a locked neighbour. Returns segment endpoints in world units; a
 *  vertical edge has x1 === x2, a horizontal edge has y1 === y2. */
export function sharedBorder(
  a: Rect,
  b: Rect,
): { x1: number; y1: number; x2: number; y2: number } | null {
  // Vertical shared edge: a's right touches b's left (or vice versa), with a
  // non-zero overlap in y.
  if (a.maxX === b.minX || a.minX === b.maxX) {
    const x = a.maxX === b.minX ? a.maxX : a.minX;
    const y1 = Math.max(a.minY, b.minY);
    const y2 = Math.min(a.maxY, b.maxY);
    if (y2 > y1) return { x1: x, y1, x2: x, y2 };
  }
  // Horizontal shared edge: a's far touches b's near (or vice versa), with a
  // non-zero overlap in x.
  if (a.maxY === b.minY || a.minY === b.maxY) {
    const y = a.maxY === b.minY ? a.maxY : a.minY;
    const x1 = Math.max(a.minX, b.minX);
    const x2 = Math.min(a.maxX, b.maxX);
    if (x2 > x1) return { x1, y1: y, x2, y2: y };
  }
  return null;
}

const WAY_COS = Math.cos(ISO_YAW);
const WAY_SIN = Math.sin(ISO_YAW);
const WAY_STEP = Math.PI / 4;

/**
 * Turn a direction on the ground (dx, dy) into one of eight ways on the screen, 0..7, clockwise from "up"
 * (0 up, 1 up and right, 2 right ... 7 up and left). The reverse of the turn in Player.ts: the stick that
 * moves the player along (dx, dy) is pushed this way. Not flattened for the camera's tilt. No allocation.
 */
export function screenWay(dx: number, dy: number): number {
  const sx = dx * WAY_COS - dy * WAY_SIN;
  const sy = dx * WAY_SIN + dy * WAY_COS; // screen y grows downward
  const turn = Math.atan2(sx, -sy); // 0 = up, clockwise positive
  return (Math.round(turn / WAY_STEP) + 8) % 8;
}

/** The aim on the first border of the route between two lands. Rebuilt only when the route changes. */
interface WayRoute {
  rects: UnlockedRect[] | null;
  from: BiomeId | null;
  to: BiomeId | null;
  found: boolean;
  vertical: boolean; // the border is a vertical edge (x is the crossing axis)
  fixed: number; // the aim on the crossing axis
  lo: number; // the aim's range along the border
  hi: number;
}
const wayRoute: WayRoute = { rects: null, from: null, to: null, found: false, vertical: false, fixed: 0, lo: 0, hi: 0 };

function landsJoin(world: World, a: BiomeId, b: BiomeId): boolean {
  return (
    world.biomes[a].unlocked &&
    world.biomes[b].unlocked &&
    sharedBorder(world.biomes[a].def.bounds, world.biomes[b].def.bounds) !== null
  );
}

/** Work out the first step of the fewest-lands route through open lands (ties by world.order). Allocates; runs on change only. */
function buildWayRoute(world: World, from: BiomeId, to: BiomeId): void {
  const r = wayRoute;
  r.rects = world.unlockedRects;
  r.from = from;
  r.to = to;
  r.found = false;
  if (from === to || !world.biomes[from].unlocked || !world.biomes[to].unlocked) return;
  // Distance to `to` through open lands, breadth first from `to`.
  const dist = new Map<BiomeId, number>([[to, 0]]);
  const queue: BiomeId[] = [to];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const id of world.order) {
      if (dist.has(id) || !landsJoin(world, cur, id)) continue;
      dist.set(id, dist.get(cur)! + 1);
      queue.push(id);
    }
  }
  const here = dist.get(from);
  if (here === undefined) return;
  for (const id of world.order) {
    if (dist.get(id) !== here - 1 || !landsJoin(world, from, id)) continue;
    const a = world.biomes[from].def.bounds;
    const b = world.biomes[id].def.bounds;
    const edge = sharedBorder(a, b)!;
    const vertical = edge.x1 === edge.x2;
    const sign = vertical ? (b.minX + b.maxX > a.minX + a.maxX ? 1 : -1) : b.minY + b.maxY > a.minY + a.maxY ? 1 : -1;
    const lo = vertical ? edge.y1 : edge.x1;
    const hi = vertical ? edge.y2 : edge.x2;
    const inset = TARGET_CHIP.wayEdgeInset;
    const roomy = lo + inset <= hi - inset;
    r.vertical = vertical;
    r.fixed = (vertical ? edge.x1 : edge.y1) + sign * TARGET_CHIP.wayPast;
    r.lo = roomy ? lo + inset : (lo + hi) / 2;
    r.hi = roomy ? hi - inset : (lo + hi) / 2;
    r.found = true;
    return;
  }
}

/**
 * The way (0..7, see `screenWay`) to push the stick from (x, y) in land `from` to head toward land `to`, or null
 * when `to` is `from`, is locked, or no open route leads there. The route crosses open lands only, as few as
 * possible; the arrow aims at the nearest point of the first border on it. Called every frame, so the route is
 * kept and looked up again only when `from`, `to` or `world.unlockedRects` is a different one.
 */
export function wayToLand(world: World, from: BiomeId, x: number, y: number, to: BiomeId): number | null {
  const r = wayRoute;
  if (r.rects !== world.unlockedRects || r.from !== from || r.to !== to) buildWayRoute(world, from, to);
  if (!r.found) return null;
  if (r.vertical) {
    const ay = y < r.lo ? r.lo : y > r.hi ? r.hi : y;
    return screenWay(r.fixed - x, ay - y);
  }
  const ax = x < r.lo ? r.lo : x > r.hi ? r.hi : x;
  return screenWay(ax - x, r.fixed - y);
}

/**
 * Where to buy bait: the open land whose Field Supply hut the player should head for, and the way (0..7, see
 * `screenWay`) to push the stick. The land is `from` when it has a hut, else the open land whose hut is nearest to
 * (x, y) in a straight line and that an open route leads to. A hut in a locked land is never named. Null when no
 * open land has a reachable hut. Called on a press, not every frame, so it may allocate.
 */
export function nearestHut(world: World, from: BiomeId, x: number, y: number): { land: BiomeId; way: number } | null {
  const own = SUPPLY_POSTS.find((p) => p.biome === from && world.biomes[from].unlocked);
  if (own) return { land: from, way: screenWay(own.x - x, own.y - y) };
  const others = SUPPLY_POSTS.filter((p) => p.biome !== from && world.biomes[p.biome].unlocked).sort(
    (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
  );
  for (const p of others) {
    const way = wayToLand(world, from, x, y, p.biome);
    if (way !== null) return { land: p.biome, way };
  }
  return null;
}

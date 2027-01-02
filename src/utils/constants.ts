/**
 * ALL tuning values live here. No magic numbers anywhere else in the codebase.
 *
 * The pure game layer works on a flat world plane in world units: `x` runs
 * left/right, `y` runs near/far (depth). The rendering layer maps those onto
 * three.js axes (game x -> three x, game y -> three z) and views the plane
 * through an OrthographicCamera tilted to an isometric angle. Speeds are
 * world-units per second.
 *
 * Catch/species/AI/spawn tuning lands in later phased PRs — each adds its own
 * block here, never a magic number out at a call site.
 */

import type { Rect } from './math';

/** Wild palette as 0xRRGGBB numbers for the three.js / rendering layer. */
export const PALETTE = {
  background: 0x0d1f12,
  /** Ground plane — deep forest green. */
  ground: 0x1d3b24,
  /** §ground-seam — the static BASE-GROUND plane under the WHOLE world. A calm muted ground-green
   *  (between the biome grounds and the deep background) shown ONLY where no biome plane covers it
   *  (the bare void past an edge), so "ground continues past the edge" reads natural instead of the
   *  stark dark `background` void-seam at the 45° iso yaw. */
  groundBase: 0x254a2e,
  /** Player marker — warm trail-blaze orange (reads against the green). */
  player: 0xffb347,
  /** Fog veil over locked biomes — the deep-shadow background colour. */
  fog: 0x0a1810,
  /** Boundary wall at the edge of the unlocked region (warm "blocked" amber). */
  boundary: 0xffcf6b,
  /** The dark ring that the bright one fills. */
  targetTrack: 0x17414d,
  /** Target ring when armed (bright cyan — "this is your catch target"). */
  targetArmed: 0x66f0ff,
  /** The "!" over an animal that looks up (wary, amber) and over one that runs (red). */
  noticeWary: 0xffc233,
  noticeFlee: 0xff5a3c,
  noticeRim: 0x14210f,
  /** Target ring when the correct bait is on it (green — "baited, calm"). */
  targetBaited: 0x6dff9b,
  /** Active-bait ground marker (warm seed-amber). */
  baitMarker: 0xffd166,
  /** Deployed hide footprint (muted khaki-green — blends with cover, reads as gear). */
  hideMarker: 0x8a9a5b,
} as const;

/** Same palette as CSS hex strings for the HTML HUD overlay. */
export const CSS_PALETTE = {
  background: '#0d1f12',
  ground: '#1d3b24',
  player: '#ffb347',
  /** Result flash: caught (green) / escaped (amber). */
  caught: '#6dff9b',
  escaped: '#ffcf6b',
} as const;

/**
 * Fixed simulation timestep, seconds. The sim ALWAYS advances in whole slices of
 * this size so it stays deterministic and frame-rate independent; the render
 * loop accumulates real frame time and steps the sim in fixed SIM_DT slices,
 * interpolating the remainder so motion is smooth at any refresh rate.
 */
export const SIM_DT = 1 / 60;

/**
 * Hard cap on a single real frame delta, seconds. A backgrounded tab can return
 * a multi-second delta; clamp it so the sim doesn't fast-forward (and the
 * accumulator doesn't spiral) when the page regains focus.
 */
export const MAX_FRAME_DT = 0.25;

/** Player body. */
export const PLAYER = {
  /** Collision half-extent AND visual half-size, world units. */
  radius: 0.4,
} as const;

/**
 * The roaming world. A finite isometric world made of BIOME cells. The starting
 * Meadow is the original square centred on the origin; the other biomes tile
 * outward from it. `halfSize` is the half-extent of ONE biome cell.
 */
export const WORLD = {
  /** Half-extent of a single biome cell from its centre, world units. The
   *  starting Meadow spans [-halfSize, +halfSize] on each axis (unchanged from
   *  the Phase 0 square), and adjacent biomes are cells of the same size tiled
   *  beside it. */
  halfSize: 20,
} as const;

/** The biomes in the world. `meadow` is the starting region. */
export type BiomeId = 'meadow' | 'woodland' | 'wetland' | 'highlands' | 'riverbank' | 'coast' | 'moor' | 'pineforest' | 'cave' | 'tidal' | 'alpine' | 'hedgerow' | 'copse' | 'estuary' | 'desert' | 'savanna';

/** Static definition of one biome: its finite bounds, display name, adjacency
 *  in the world graph, initial unlocked state, and ground tint. */
export interface BiomeDef {
  id: BiomeId;
  displayName: string;
  /** Finite footprint in world units. */
  bounds: Rect;
  /** Whether the biome is enterable. Only the Meadow starts unlocked; the
   *  unlock MECHANISM (missions) arrives in a later PR — this is just the
   *  initial state so the locked-but-visible rendering has something to read. */
  unlocked: boolean;
  /** Adjacent biome ids (graph edges). RENDER-ONLY (the locked-but-visible dim/fog/
   *  wall) — NOT the unlock logic (that's the tier/prereq chain below). */
  adjacent: BiomeId[];
  /** World Expansion (§4.2) — the difficulty / unlock-RING order: 0 = the starting hub
   *  (Meadow), rising outward as biomes unlock. Distinct from a species' catch-`tier`
   *  (this is the biome's place in the access ladder); the roster's difficulty climbs with
   *  it. */
  tier: number;
  /** World Expansion (§4.2) — the access GATE: the biome whose mission-SET must complete to
   *  unlock this one (the linear chain, made explicit metadata) — `undefined` for the hub.
   *  RE-EXPRESSES `BIOME_SET_UNLOCK`'s inverse (BIOME_SET_UNLOCK[prereq] === this id); an
   *  escalated gate (the Highlands) additionally carries its research-wrap via
   *  `BIOME_GATE_CHALLENGES` + the R2 project — UNCHANGED. WE0 adds this as DESCRIPTIVE
   *  metadata; the existing unlock logic still runs off BIOME_SET_UNLOCK (behavior-neutral).
   *  WE-each reads it when adding biomes. */
  prereq?: BiomeId;
  /** Ground tint, 0xRRGGBB. */
  color: number;
}

/** Half-size of one biome cell, and the centre-to-centre pitch of the grid (one
 *  full cell, so adjacent cells share an edge with no gap). */
const CELL = WORLD.halfSize;
const PITCH = CELL * 2;

/** §hedgerow — the CONNECTOR ribbon's depth on the TRAVEL axis (world units). Thin (a corridor), while
 *  the ribbon stays FULL-WIDTH (2·CELL) on the SHARED axis so the full-edge clamp assumption holds. */
const HEDGEROW_DEPTH = 8;

/** A square biome cell of half-size CELL centred at (cx, cy). */
function cell(cx: number, cy: number): Rect {
  return { minX: cx - CELL, minY: cy - CELL, maxX: cx + CELL, maxY: cy + CELL };
}

/** Iteration order for the biome graph (deterministic; render + lookup order). */
export const BIOME_ORDER: readonly BiomeId[] = ['meadow', 'woodland', 'wetland', 'highlands', 'riverbank', 'coast', 'moor', 'pineforest', 'cave', 'tidal', 'alpine', 'hedgerow', 'copse', 'estuary', 'desert', 'savanna'];

/**
 * The THROUGH-LINE (§4.3 TL1) — the soul layer's first slice. A biome's "thriving" derives from
 * how thoroughly you've STUDIED it (species catalogued + a GUARDED research bonus). It is purely
 * COSMETIC: a warmth GRADE on the biome ground + a soft qualitative WORD in the journal. Nothing
 * gameplay reads it. Activity-paced (rises by PLAY — catching/studying — never wall-clock).
 */
export const THRIVING = {
  /** Blend weights when a biome HAS research projects; with none, species-catalogued is used
   *  ALONE (guarded — no division by zero). Species-catalogued is the universal primary signal. */
  speciesWeight: 0.85,
  researchWeight: 0.15,
  /** The warmth GRADE (render): the unlocked-biome ground colour lerps from a SUBTLE muted
   *  baseline (thriving 0) to full/rich (thriving 1). ⚠️ NOT the locked-dim (0.45, for LOCKED
   *  biomes) — calm and quiet, never drab; the world looks GOOD at zero thriving, just stiller. */
  grade: {
    minSaturation: 0.82, // thriving 0 -> 82% of the biome's saturation (subtly muted)
    minLightness: 0.95, // thriving 0 -> 95% lightness (a gentle calm; err toward SUBTLE, not drab)
  },
  /** The qualitative journal WORD bands (ascending `min`) — no number, no meter. */
  bands: [
    { min: 0, word: 'quiet' },
    { min: 0.25, word: 'waking' },
    { min: 0.6, word: 'alive' },
    { min: 0.9, word: 'flourishing' },
  ],
} as const;

/**
 * §4.6 D1a — the SEASONAL re-grade (render). `seasonalGrade(base, season)` shifts a biome's ground
 * colour by season; it COMPOSES with the warmth grade — finalGround = warmthGrade(seasonalGrade(base,
 * season), thriving) — so the world is BOTH seasonal AND thriving (compose, never replace). Each
 * season is a photographic colour grade: a saturation scale + a blend toward a seasonal TINT (a tint
 * blend reads as the season's mood while preserving each biome's identity — a uniform hue rotation
 * would wreck biomes whose base hue isn't green). ⚠️ SUMMER is the IDENTITY (tintAmount 0, satScale 1)
 * → a summer-pinned scene renders byte-for-byte as today (the existing L2 baselines never move). Winter
 * also drops a translucent SNOW overlay (per-biome opt-in, SNOW_BIOMES). Tuned on device (the look gate).
 */
export const SEASONAL = {
  grade: {
    // spring: fresher, a touch brighter + more saturated, a light green-gold tint.
    spring: { tint: 0xbff29a, tintAmount: 0.1, satScale: 1.06 },
    // ⚠️ summer: the IDENTITY — no tint, no sat change (today's look; baselines don't move).
    summer: { tint: 0xffffff, tintAmount: 0.0, satScale: 1.0 },
    // autumn: a light harvest gold. It has to be light: most of the cast is brown, and vanishes into a dark amber.
    autumn: { tint: 0xffc94d, tintAmount: 0.55, satScale: 1.0 },
    // winter: cool + lightened toward a blue snow shade. The blue is what sets it off from the cast: dark animals stand
    // out by lightness, and the white ones (gull, snow bunting) by colour.
    winter: { tint: 0xa9cbee, tintAmount: 0.4, satScale: 0.9 },
  },
  /** The winter SNOW overlay — a translucent white plane over a snow-opt-in biome's ground (the
   *  established fog-veil pattern). Just above the ground, and drawn BEFORE the player and the animals. */
  snow: {
    color: 0xcfe4fb,
    opacity: 0.6,
    y: 0.03, // just above the ground plane (the fog veil sits at fogY 0.02 over LOCKED biomes — disjoint)
  },
} as const;

/** §4.6 D1a — which biomes get the winter SNOW overlay (per-biome opt-in). `false` means a land without our four
 *  seasons: its ground also keeps its own colour all year. The Cave is underground →
 *  never snows; every surface biome does. A future tuning knob (e.g. the coast lighter) is a data edit. */
export const SNOW_BIOMES: Partial<Record<BiomeId, boolean>> = {
  meadow: true,
  woodland: true,
  wetland: true,
  highlands: true,
  riverbank: true,
  coast: true,
  moor: true,
  pineforest: true,
  cave: false, // underground — no snow
  tidal: true,
  alpine: true,
  // §hedgerow — the lane and the copse lie beside the meadow, under the same sky.
  hedgerow: true,
  copse: true,
  // §migration — the open estuary mud takes a winter frost-wash (reinforces the thronged-winter identity).
  estuary: true,
  // §desert — the hot Sonoran desert does NOT snow (a warm-climate biome; the honest-omission discipline).
  desert: false,
  // §savanna — the tropical East-African savanna does NOT snow (a warm-climate biome).
  savanna: false,
};

/**
 * §4.6 D1b — SEASONAL EMPHASIS (the 2nd seasons slice): honest phenology as ABUNDANCE, NEVER a gate.
 * ⚠️ THE SPINE: the season weights a species' SPAWN abundance (the lottery weight); it NEVER touches
 * ELIGIBILITY (eligibleSpecies is byte-unchanged) — so every species stays findable in EVERY season. A
 * `seasonTag` (a MINORITY of genuinely-migratory species; residents are untagged → flat 1.0) selects an
 * abundance CURVE; the multiplier is ALWAYS ≥ the floor (> 0), so a winter player can ALWAYS find a
 * summer visitor (just rarer). The catch FORMULA is untouched — abundance ≠ catch difficulty.
 */
export type SeasonalTag = 'summer-visitor' | 'winter-visitor';

/** ⚠️ The hard ABUNDANCE FLOOR — seasonalAbundance is NEVER below this (> 0), so nothing is ever
 *  un-findable by season (the anti-lockout spine). Every curve value below already clears it; the floor
 *  is the structural guarantee a careless future edit can't breach. */
export const SEASONAL_ABUNDANCE_FLOOR = 0.25;

/** The per-tag abundance CURVE (the spawn-weight multiplier by season). Summer visitors peak in summer
 *  and thin (never gone) by winter; winter visitors the reverse. All values clear the floor (> 0). */
export const SEASONAL_ABUNDANCE: Record<SeasonalTag, Record<Season, number>> = {
  'summer-visitor': { spring: 1.0, summer: 2.0, autumn: 0.6, winter: 0.3 },
  'winter-visitor': { spring: 0.5, summer: 0.3, autumn: 1.2, winter: 2.0 },
};

/** §4.6 D1b — the honest phenology TEACHING note per tag (shown on the dex card for a tagged species).
 *  ⚠️ Reinforces the spine: "scarce, never quite gone" — the abundance shifts, the content never locks. */
export const SEASONAL_NOTE: Record<SeasonalTag, string> = {
  'summer-visitor':
    'A summer visitor — here to breed through the warm months, most numerous in summer, and scarce (though never quite gone) by winter.',
  'winter-visitor':
    'A winter visitor — arriving as the cold draws in, most numerous in winter, and scarce (though never quite gone) by summer.',
};

/**
 * §migration — THE HEADCOUNT LEVER (the estuary's crux; the ONE new spawn mechanic). The D1b
 * `seasonalAbundance` above is the COMPOSITION axis — a relative lottery WEIGHT (which species is drawn)
 * on a fixed, season-blind pool. It can NEVER make a place look emptier, because the pool always
 * saturates to SPAWN.maxAnimals. "Empty summer vs thronged winter" is a SECOND, ORTHOGONAL axis —
 * absolute HEADCOUNT — which nothing varied by season until now.
 *
 * This per-biome seasonal scalar modulates the EFFECTIVE active cap (see `effectiveCap` in Spawn.ts).
 * ⚠️ THE SPINE: it scales the cap DOWN, NEVER up (every value ≤ 1 → ≤ SPAWN.maxAnimals; the pool ARRAY
 * stays size maxAnimals — no new allocation), and the floor SEASONAL_POP_MIN_ACTIVE keeps it ≥ 2 (the
 * mudflat is NEVER literally empty → catch never locked out → with the season-independent eligibility +
 * the abundance floor, every species stays findable even in a 2-slot summer). A biome OMITTED here reads
 * `?? 1` → its cap is exactly SPAWN.maxAnimals (today's behaviour, byte-unchanged for every existing biome).
 */
export const BIOME_SEASONAL_POP: Partial<Record<BiomeId, Record<Season, number>>> = {
  // The estuary's whole identity: near-bare summer (a few resident stragglers on open mud), a thronged
  // autumn/winter (clouds of Arctic migrant waders). round(12 × ·): spring 6, summer 2, autumn 10, winter 12.
  estuary: { spring: 0.5, summer: 0.2, autumn: 0.85, winter: 1.0 },
};

/** ⚠️ The never-empty FLOOR on the effective active cap — the headcount lever never drops a biome below
 *  this many active animals (so the mudflat is never literally empty; catch + always-findable hold even
 *  at the dramatic summer setting). The structural anti-lockout guarantee for the headcount axis. */
export const SEASONAL_POP_MIN_ACTIVE = 2;

/**
 * §desert — THE TIME-OF-DAY HEADCOUNT LEVER (the desert's crux; the day-night TWIN of BIOME_SEASONAL_POP).
 * The existing day-phase system is the COMPOSITION axis — `eligibleSpecies` gates WHICH species are out by
 * `activityWindow` (nocturnal at night, etc). It can NEVER make a place look emptier at noon, because the
 * pool still saturates to SPAWN.maxAnimals from whatever IS eligible. "An empty furnace at midday vs a cool
 * night alive with the nocturnal cast" is a SECOND, ORTHOGONAL axis — absolute HEADCOUNT by time of day —
 * which nothing varied until now (BIOME_SEASONAL_POP is the SEASON twin of this).
 *
 * This per-biome, per-PHASE scalar modulates the EFFECTIVE active cap (see `effectiveCap` in Spawn.ts),
 * COMPOSING with the season scalar (cap = maxAnimals × seasonScalar × timeScalar, floored). ⚠️ THE SPINE
 * (identical to the season lever's): every value ≤ 1 → it only ever scales the cap DOWN (the pool ARRAY
 * stays size maxAnimals — no new allocation), and the SEASONAL_POP_MIN_ACTIVE floor keeps it ≥ 2 (the desert
 * is NEVER literally empty even at the furnace of midday → catch never locked out → with the season-flat,
 * phase-independent eligibility floor, the day-active cast always holds the midday floor). A biome OMITTED
 * here reads `?? 1` → its cap is unchanged by time of day (every existing biome byte-unchanged).
 */
export const BIOME_TIME_POP: Partial<Record<BiomeId, Record<DayPhase, number>>> = {
  // The Sonoran's whole identity: a near-bare furnace at midday (round(12 × 0.2) = 2, the day-active few on
  // the hot open sand), a teeming cool night (12 — the nocturnal cast out in force), the crepuscular peaks
  // between. WHEN you visit changes HOW ALIVE the desert is — the nocturnality lesson, felt as headcount.
  desert: { dawn: 0.7, day: 0.2, dusk: 0.85, night: 1.0 },
};

/**
 * §4.6 D1c-i — SEASONAL COVER/FLORA re-dress (render). The cover props re-TINT by season (reusing the
 * D1a seasonalGrade — gold autumn, frost-washed winter, fresh spring; ⚠️ summer is the IDENTITY → the
 * existing baselines don't move). Per-biome + honest: only FOLIAGE biomes (grass/ferns/reeds) re-tint;
 * the ROCK biomes (highlands/cave/alpine) stay AUSTERE (stone doesn't change); the cave has no season at
 * all. Bloom (sparse flower accents) is the meadow's alone. ⚠️ The Pine canopies are EVERGREEN — NOT
 * re-tinted (conifers don't gold); only the pineforest's bracken understory golds. The honest-omission
 * discipline, again (no bloom in the alpine, no season in the cave).
 */
export const SEASONAL_FLORA: Partial<Record<BiomeId, { foliage: boolean; bloom: boolean }>> = {
  meadow: { foliage: true, bloom: true }, // grass — golds/frosts + the spring/summer bloom
  woodland: { foliage: true, bloom: false }, // bracken golds
  wetland: { foliage: true, bloom: false }, // reeds brown-gold
  riverbank: { foliage: true, bloom: false }, // reeds brown-gold
  coast: { foliage: true, bloom: false }, // marram grass — subtle/cool
  moor: { foliage: true, bloom: false }, // grass gold-brown
  pineforest: { foliage: true, bloom: false }, // ⚠️ the BRACKEN understory golds; the pines stay evergreen (untracked)
  tidal: { foliage: true, bloom: false }, // saltmarsh grass — cool winter
  highlands: { foliage: false, bloom: false }, // rocks — austere stone
  cave: { foliage: false, bloom: false }, // ⚠️ underground — no season, no dressing
  alpine: { foliage: false, bloom: false }, // ⚠️ AUSTERE year-round — bare scree, never bloom
  hedgerow: { foliage: true, bloom: false }, // §hedgerow — bramble/hawthorn golds + berries in autumn
  copse: { foliage: true, bloom: false }, // §hedgerow — hazel understory golds (a deciduous coppice)
  estuary: { foliage: false, bloom: false }, // §migration — open mud: no cover-foliage to re-tint (the ground still grades)
};

/** §4.6 D1c-i — the seasonal dressing prims/toggles (no magic numbers). Sparse + tasteful. */
export const SEASONAL_DRESSING = {
  /** The SPRING bloom accents — a FEW small bright flower dots per opted-in cover spot (toggled visible
   *  in SPRING only; ⚠️ NOT summer, so summer stays today's look + the 10 baselines don't move). Sparse
   *  + small is the whole discipline (not a flower riot). */
  bloom: {
    count: 4, // per cover spot — sparse
    radius: 0.06,
    height: 0.16, // sits among the blade tips
    colors: [0xe8c84a, 0xd76a8a, 0xeae4ee], // buttercup yellow / campion pink / cow-parsley white
    tuftRadiusFactor: 0.8, // flowers sit within the grass tuft (fraction of the fill radius)
    angleOffset: 0.5, // angular offset from the blades so they don't overlap exactly
    roughness: 0.9,
  },
  /** Winter "bare": hide every Nth grass blade for a thinner, frosted tuft (the tint does the rest). */
  winterThinEvery: 4,
} as const;

/**
 * §4.6 D1c-ii — the SEASONAL AMBIENT particle layer (a NEW bounded pool — there was no TL2 to extend).
 * MODEST density: the D1a snow GROUND overlay does winter's heavy lifting; the air adds a gentle drift
 * (one calm wintry read, not a blizzard). Per season: spring pollen, summer motes, autumn falling leaves
 * (trees only), winter drifting snow. ⚠️ A FIXED pool (`maxCount`) — the buffer is allocated ONCE; the
 * frame loop only mutates floats in place (NO per-frame alloc). `drawRange` limits the rendered count per
 * season (density without re-alloc). Freeze → static (seeded, not advanced). Tuned on device (the feel).
 */
export const SEASONAL_AMBIENT = {
  /** The FIXED pool size — the buffer is always this big; setDrawRange limits the rendered count. */
  maxCount: 64,
  /** The local drift box around the player (world units) — particles wrap within it as they fall/sway. */
  box: { width: 32, height: 16, depth: 32 },
  /** Global particle opacity (shared across all seasons). */
  opacity: 0.85,
  /** Vertical frequency of the lateral sway oscillation (shared across all seasons). */
  swayFreq: 0.6,
  /** Per-season drift: `count` ≤ maxCount (MODEST — dial on device); `driftY` = fall speed (u/s);
   *  `sway` = lateral wobble (u/s); `color`/`size` = the look. */
  spring: { count: 20, color: 0xe8e6b8, size: 0.22, driftY: 0.25, sway: 0.4 }, // pale pollen, slow float
  summer: { count: 26, color: 0xfff0c4, size: 0.12, driftY: 0.1, sway: 0.5 }, // fine motes, gentle shimmer
  autumn: { count: 24, color: 0xc6792c, size: 0.34, driftY: 1.0, sway: 0.9 }, // tumbling leaves (trees only)
  winter: { count: 30, color: 0xeef3f7, size: 0.24, driftY: 0.7, sway: 0.5 }, // ⚠️ MODEST snow (the ground does the rest)
} as const;

/**
 * The biome graph. A 2x2 grid of equal cells:
 *
 *     WOODLAND (0, +PITCH) | HIGHLANDS (+PITCH, +PITCH)
 *     MEADOW   (0, 0)      | WETLAND   (+PITCH, 0)
 *
 * The Meadow is unlocked and centred on the origin (so its bounds equal the
 * original world square); the other three exist in the graph but are locked.
 */
export const BIOMES: Record<BiomeId, BiomeDef> = {
  meadow: {
    id: 'meadow',
    displayName: 'Meadow',
    bounds: cell(0, 0),
    unlocked: true,
    adjacent: ['woodland', 'wetland', 'hedgerow'], // §hedgerow — the Meadow set forks to the corridor too
    tier: 0, // the starting hub
    color: 0x2f6b3a,
  },
  woodland: {
    id: 'woodland',
    displayName: 'Woodland',
    bounds: cell(0, PITCH),
    unlocked: false,
    adjacent: ['meadow', 'highlands', 'pineforest'], // §4.2 — the BRANCH: forks N into the pine forest
    tier: 1,
    prereq: 'meadow', // the Meadow set unlocks the Woodland (gentle gate)
    color: 0x244f2c,
  },
  wetland: {
    id: 'wetland',
    displayName: 'Wetland',
    bounds: cell(PITCH, 0),
    unlocked: false,
    adjacent: ['meadow', 'highlands'],
    tier: 2,
    prereq: 'woodland', // the Woodland set unlocks the Wetland (gentle gate)
    color: 0x2a5a55,
  },
  highlands: {
    id: 'highlands',
    displayName: 'Highlands',
    bounds: cell(PITCH, PITCH),
    unlocked: false,
    adjacent: ['woodland', 'wetland', 'riverbank', 'moor'], // §4.2 — the BRANCH: forks E to the Moor
    tier: 3,
    // The Wetland set unlocks the Highlands — but ESCALATED: also research-mouse-night
    // (BIOME_GATE_CHALLENGES) + the R2 research wrap. The prereq names the set; the wrap is
    // unchanged.
    prereq: 'wetland',
    color: 0x4a4f57,
  },
  // World Expansion (§4.2) — RIVERBANK, the first NEW biome: a flowing-water reach north of
  // the Highlands (a new equal cell, edge-adjacent — the rectangular clamp extends to it
  // unchanged). Tier 4, reached by RESEARCH past the Highlands. The river reuses the #55
  // water discs (rendered as a band); the water vole flees into it (the dip-net call-back).
  riverbank: {
    id: 'riverbank',
    displayName: 'Riverbank',
    bounds: cell(PITCH, PITCH * 2), // north of the Highlands — [20,60] x [60,100]
    unlocked: false,
    adjacent: ['highlands', 'coast', 'pineforest', 'cave'], // §4.2 — the pine forest (W) + the cave (E, the river goes underground)
    tier: 4,
    prereq: 'highlands', // the Highlands set + the R2 wrap precede it; its own gate is research-rabbit-dawn
    color: 0x35756b,
  },
  // World Expansion (§4.2) — COAST, the 2nd new biome: a SEA-dominant shore north of the
  // Riverbank (the river meets the sea). A new equal cell — the clamp extends unchanged. The
  // SEA is a large #55 water region on the cell's OUTER (north / world-boundary) edge — NOT
  // covering the shared y=100 seam, so the beach edge stays walkable to the Riverbank. An OPEN
  // biome (2 cover spots) — BOTH biome nets shine (throwing on the beach, dip across the sea).
  coast: {
    id: 'coast',
    displayName: 'Coast',
    bounds: cell(PITCH, PITCH * 3), // north of the Riverbank — [20,60] x [100,140]
    unlocked: false,
    adjacent: ['riverbank', 'tidal', 'desert'], // §4.2 — the saltmarsh abuts E; §desert — the Sonoran abuts W (the green shore → sand)
    tier: 5,
    prereq: 'riverbank', // gated by research-mouse-dusk + the unlock-the-coast project
    color: 0xc9b489, // sand / shingle
  },
  // §4.2 — HEATHLAND/MOOR: the 1st BRANCHED biome (the world goes 2D). EAST of the Highlands
  // [60,100]x[20,60] — the moor on the mountain's flank. The Highlands now unlocks BOTH the
  // Riverbank AND the Moor (BIOME_SET_UNLOCK forks). Gated by the Highlands set + the shared
  // §4.1c challenge + a NEW multi-condition mastery challenge (the #92 unblock).
  moor: {
    id: 'moor',
    displayName: 'Heath',
    bounds: cell(PITCH * 2, PITCH), // east of the Highlands — [60,100] x [20,60]
    unlocked: false,
    adjacent: ['highlands', 'cave', 'alpine'], // §4.2 — the cave abuts N; the alpine summit abuts E (the Moor's first arm)
    tier: 4, // a parallel arm off the Highlands (like the Riverbank)
    prereq: 'highlands',
    color: 0x6a4f72, // heather purple
  },
  // §4.2 — PINE FOREST / BOREAL: the 1st CLOSED/dense biome (everything else is open ground) + the
  // 1st TALL geometry (an instanced pine scatter). A 2nd arm off the Woodland (the broadleaf wood
  // deepens into the old boreal pine forest), NW at [-20,20]x[60,100] — edge-adjacent to the
  // Woodland (S) and the Riverbank (E). Gated by the Woodland set + a multi-condition challenge.
  pineforest: {
    id: 'pineforest',
    displayName: 'Pine Forest',
    bounds: cell(0, PITCH * 2), // north of the Woodland — [-20,20] x [60,100]
    unlocked: false,
    adjacent: ['woodland', 'riverbank', 'desert'], // §desert — the Sonoran abuts N (a render-only breadcrumb; the desert's prereq is the Coast)
    tier: 2, // a parallel arm off the Woodland (like the Wetland)
    prereq: 'woodland',
    color: 0x1b3a2e, // deep boreal needle-green
  },
  // §4.2 — CAVE / UNDERGROUND: the always-dark biome. The river vanishes underground into a cave
  // system, E of the Riverbank [60,100]x[60,100], N of the Moor. ⚠️ The TWIST is DATA: its species use
  // the EXISTING activityWindow:'any' (active every phase — cave-dwellers ignore the surface cycle);
  // the cave does NOT touch the clock. DARK via the GROUND COLOUR (a near-black slate) with the lights
  // UNCHANGED — lit entities POP against it. An underground POOL (#55 water) is the eel's home.
  cave: {
    id: 'cave',
    displayName: 'Cave',
    bounds: cell(PITCH * 2, PITCH * 2), // east of the Riverbank — [60,100] x [60,100]
    unlocked: false,
    adjacent: ['riverbank', 'moor'],
    tier: 5, // off the Riverbank (like the Coast), the wary/rare cave fauna
    prereq: 'riverbank',
    color: 0x141a1e, // near-black cool slate — the always-dark underground
  },
  // §4.2 — TIDAL / SALTMARSH / ESTUARY: the 5th-DIET biome (shellfish — the oystercatcher comes home).
  // A water-heavy brackish marsh E of the Coast [60,100]x[100,140] — the Coast's first arm (a single-
  // successor extension off the previously-terminal shore; the world widens NE). Reuses the #55 tidal
  // pools. Tier 6 (past the tier-5 Coast). A muted olive-mud saltmarsh palette.
  tidal: {
    id: 'tidal',
    displayName: 'Saltmarsh',
    bounds: cell(PITCH * 2, PITCH * 3), // east of the Coast — [60,100] x [100,140]
    unlocked: false,
    adjacent: ['coast', 'estuary'], // §migration — the open estuary mudflats abut the saltmarsh to the east (symmetric)
    tier: 6,
    prereq: 'coast',
    color: 0x5e6850, // muted olive-mud — brackish saltmarsh / mudflat
  },
  // §4.2 — ALPINE / MONTANE SUMMIT: the difficulty CEILING (the endgame mastery biome). The bare rocky
  // tops ABOVE the heather, E of the Moor [100,140]x[20,60] — the Moor's first arm (a single-successor
  // extension off the previously-terminal heather; the climb reads Highlands → Moor → Alpine summit).
  // ⚠️ TIER 5 (moor(4)+1) — NOT a Tier widen: the difficulty is the SPECIES tuning (the wariest, lowest
  // base rates, lowest cover), never the tier number (shakeCountForTier clamps at 5). Pure data — the
  // exposure (low cover + high wariness) IS the challenge; a TAME snow-bunting valve keeps the floor fair.
  alpine: {
    id: 'alpine',
    displayName: 'Alpine Summit',
    bounds: cell(PITCH * 3, PITCH), // east of the Moor — [100,140] x [20,60]
    unlocked: false,
    adjacent: ['moor'],
    tier: 5, // moor(4)+1; the access ladder depth — NOT the catch difficulty (that's the species)
    prereq: 'moor',
    color: 0x8a8f96, // cold grey scree / bare rock — the exposed summit above the heather
  },
  // §hedgerow — the CONNECTOR (the recon's novel topology): a thin, FULL-WIDTH ribbon LINKING the Meadow
  // (one end) to the isolated Hazel Copse (the other). ⚠️ Full 40 wide on the SHARED (x) axis, thin
  // (HEDGEROW_DEPTH=8) on the TRAVEL (y) axis → it shares its WHOLE edge with each neighbour, so the
  // computeUnlockedRects FULL-EDGE assumption HOLDS (zero clamp change; the partial-edge over-permit
  // warning sidestepped). South of the Meadow: [-20,20] x [-28,-20]. A tree NODE (one prereq) — the chain
  // meadow → hedgerow → copse is a LINEAR segment, not a cycle. Connectivity is TAUGHT by traversal.
  hedgerow: {
    id: 'hedgerow',
    displayName: 'Hedgerow',
    bounds: { minX: -CELL, minY: -CELL - HEDGEROW_DEPTH, maxX: CELL, maxY: -CELL }, // [-20,20] x [-28,-20]
    unlocked: false,
    adjacent: ['meadow', 'copse'], // the two ends it links
    tier: 1, // unlocked from the Meadow set (a gentle gate, like the Woodland)
    prereq: 'meadow',
    color: 0x3d5a30, // a mixed bramble-and-hawthorn hedge green (distinct from the meadow/woodland)
  },
  // §hedgerow — the HAZEL COPSE: the isolated remnant the corridor connects to (the dormouse's true home;
  // hazel coppice). A small stand SOUTH of the hedgerow — [-20,20] x [-68,-28], full-width on its shared
  // (north) edge with the ribbon. ⚠️ Reachable ONLY via the hedgerow (its prereq IS the hedgerow) → you
  // MUST traverse the corridor to reach it (connectivity load-bearing). Distinct from the Woodland/Pine:
  // a fragmented REMNANT, not a forest.
  copse: {
    id: 'copse',
    displayName: 'Hazel Copse',
    bounds: cell(0, -(CELL * 2 + HEDGEROW_DEPTH)), // centre (0,-48) → [-20,20] x [-68,-28]
    unlocked: false,
    adjacent: ['hedgerow'],
    tier: 2, // a step beyond the corridor
    prereq: 'hedgerow',
    color: 0x2a4420, // dappled coppice floor — a warm, shaded woodland-edge green
  },
  // §migration — the estuary MIGRATION HUB: the great tidal mudflats EAST of the saltmarsh, a major
  // end of a great migratory flyway. A proven full-cell, full-edge fork-node at cell(PITCH*3, PITCH*3) =
  // [100,140] x [100,140], one cell out to sea past the Tidal saltmarsh. ⚠️ A normal square cell on a
  // full shared edge → the computeUnlockedRects FULL-EDGE assumption HOLDS → ZERO clamp change (the
  // proven node, NOT the hedgerow ribbon). Tier 7 (past the tier-6 Tidal), prereq 'tidal'. Its IDENTITY
  // is dramatic seasonal HEADCOUNT (BIOME_SEASONAL_POP): near-bare in summer, thronged in winter.
  estuary: {
    id: 'estuary',
    displayName: 'Estuary',
    bounds: cell(PITCH * 3, PITCH * 3), // east of the Tidal — [100,140] x [100,140]
    unlocked: false,
    adjacent: ['tidal'],
    tier: 7,
    prereq: 'tidal',
    color: 0x4a5648, // wet grey-brown mudflat (cooler + darker than the tidal's olive saltmarsh)
  },
  // §desert — the SONORAN DESERT (B2): the first WORLDWIDE-by-design biome + the first NON-TEMPERATE
  // climate. A hot, arid open cell WEST of the Coast (the green shore gives way to sand — a real coastal-
  // desert transition, e.g. Baja). A full-cell full-edge fork off the Coast → ZERO clamp change (the proven
  // node, like the estuary). OPEN terrain (≤ OPEN_BIOME_COVER_MAX cover → the throwing-net biome; legible).
  // Its identity is the TIME-of-day headcount swing (BIOME_TIME_POP): an empty midday furnace, a night alive
  // with the nocturnal cast — the desert-adaptation/nocturnality lesson, felt. Season-FLAT for now (the D1
  // desert bloom is deferred); NO day-night world lighting (deferred — nocturnality reads via the HUD + the
  // spawn swing, not a lit scene).
  desert: {
    id: 'desert',
    displayName: 'Sonoran Desert',
    bounds: cell(0, PITCH * 3), // west of the Coast — [-20,20] x [100,140]
    unlocked: false,
    adjacent: ['coast', 'pineforest', 'savanna'], // shares its E edge with the Coast (the prereq) + its S edge with the Pine Forest + its N edge with the Savanna (render-only breadcrumbs)
    tier: 6, // a parallel arm off the Coast (tier 5) — like the Moor off the Highlands
    prereq: 'coast',
    color: 0xc9a05a, // warm ochre sand — the FIRST non-temperate ground tone (a confident departure from the greens)
  },
  // §savanna — the AFRICAN SAVANNA (worldwide rebalance R1): the first AFRICAN biome + the most iconic
  // world fauna (lion/zebra/giraffe). A vast OPEN grassland NORTH of the Desert — the arid sand grades into
  // the great grass plains (a real desert→savanna ecological transition, the Sahel). A full-cell full-edge
  // successor off the Desert → ZERO clamp change (the proven node, like the Desert off the Coast). OPEN
  // terrain (≤ OPEN_BIOME_COVER_MAX cover → the throwing-net biome; legible — sparse acacia only). Its
  // identity is the open-plain FOOD WEB (the lion apex over the grazing herds) + the great migration. The
  // first regional-cluster member ("Africa" — R0's labels are a separate slice). The 6th MEAT diet (the
  // lion's real prey) ships here.
  savanna: {
    id: 'savanna',
    displayName: 'African Savanna',
    bounds: cell(0, PITCH * 4), // north of the Desert — [-20,20] x [140,180]
    unlocked: false,
    adjacent: ['desert'], // shares its S edge with the Desert (the prereq) — the warm-lands cluster
    tier: 7, // a single-successor extension off the Desert (tier 6), research-gated like the Estuary
    prereq: 'desert',
    color: 0xc2b85a, // golden dry savanna grass — a YELLOW-gold straw, distinct from BOTH the temperate greens AND the desert's red-ochre sand
  },
};

/** How locked-but-adjacent biomes are rendered — visible (the metroidvania
 *  breadcrumb) but clearly out of reach. */
export const BIOME_RENDER = {
  /** Locked biome ground is darkened by this factor (0..1) so it reads as
   *  "there, but not yet yours". */
  lockedDim: 0.45,
  /** Opacity of the translucent fog veil drawn over locked biomes. */
  fogOpacity: 0.4,
  /** Small +y offset of the fog veil above the ground (avoids z-fighting). */
  fogY: 0.02,
  /** Boundary wall (at the edge between the unlocked region and a locked
   *  neighbour) — height + thickness in world units, and opacity (semi-
   *  transparent so the locked land is still visible past it). */
  wallHeight: 1.2,
  wallThickness: 0.3,
  wallOpacity: 0.55,
  /** §ground-seam — the static BASE-GROUND plane (PALETTE.groundBase). `baseMargin` extends it
   *  generously past the world bounding box on every side (so the plane's OWN edge is never near the
   *  view, even standing at a world corner); `baseY` sits it just BELOW the biome ground planes
   *  (y=0) — far enough under to never z-fight at the iso distance, visually flush — so the biome /
   *  locked planes draw OVER it and it shows only in the bare void. */
  baseMargin: 60,
  baseY: -0.05,
} as const;

// ===========================================================================
// Time of day
// ===========================================================================

/** The four phases of the day-night cycle. Time of day gates which species are
 *  out (the educational mechanic: crepuscular animals only at dawn/dusk, etc). */
export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

/** §4.6 D1 — the four real-world seasons. The season is ATMOSPHERE + TEACHING, NEVER a gate
 *  (the hybrid: the world reflects the real season but nothing is ever missable). D1a reads it
 *  for the seasonal RE-GRADE only; the spawn EMPHASIS (still never exclusion) is the D1b slice. */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/** Which half of the world — flips the season-by-month mapping (Dec is winter up north, summer
 *  down south). Northern is the default (the roster is temperate Northern-Hemisphere wildlife); a Southern setting is a
 *  future data swap, never a rewrite — the `hemisphere` arg is threaded from day one. */
export type Hemisphere = 'northern' | 'southern';

/** A species' activity window: one day phase, or ANY (out at all hours). */
export type ActivityWindow = DayPhase | 'any';

/** Activity labels for the Field Journal card and species detail. An 'any' species is out in every
 *  phase, including night. The research-mouse-night and research-rabbit-night riddles send players
 *  to the field guide to identify these species from this fact. */
export const ACTIVITY_LABEL: Record<ActivityWindow, string> = {
  any: 'Active day and night',
  dawn: 'Active at dawn',
  day: 'Active by day',
  dusk: 'Active at dusk',
  night: 'Active at night',
};

/** §chip-detail — the species detail sheet's DERIVED "how to approach" tip. The wary/bold split is a
 *  PURE read of the existing `detectionRadius` (a wary species genuinely bolts from further) — no
 *  authored lore, the mechanic IS the tip. `waryThreshold` is pinned from the real roster spread
 *  (radius range 2–5.5, median ≈3.6) at a natural value-gap (3.8 → 4.0): ≥4 are the skittish larger
 *  fauna (deer / hare / marten / otter / seal / badger), <4 the small birds & mice that let you close. */
export const SPECIES_DETAIL = {
  waryThreshold: 4.0,
  waryTip: 'Skittish — approach slowly, from cover.',
  boldTip: 'Will feed in the open — approach gently.',
  /** For a mission ANY animal counts for (a land or a time-of-day mission): no one species is named. */
  anyLand: 'Any land',
  ownHours: 'each animal keeps its own hours',
  anyAnimalTip: 'Any animal counts. Bait for the one you see.',
} as const;

/** §4.2 — the Cave stays dark through the surface day/night cycle. Its `'any'`-window species
 *  get this label on the journal card and species detail sheet. */
export const CAVE_ACTIVITY_LABEL = 'Active in the dark, round the clock';

/** Display for the HUD time-of-day indicator: a short label + a zero-asset
 *  unicode glyph per phase (so a kid instantly reads "it's dusk"). */
export const DAY_PHASE_DISPLAY: Record<DayPhase, { label: string; icon: string }> = {
  dawn: { label: 'Dawn', icon: '🌅' },
  day: { label: 'Day', icon: '☀️' },
  dusk: { label: 'Dusk', icon: '🌆' },
  night: { label: 'Night', icon: '🌙' },
};

/** Labels for the organised panels (Mission Active/Completed sections, Journal
 *  per-biome headers). No magic strings out in the renderers. */
export const PANEL_LABELS = {
  /** Mission section headers. */
  missionsActive: 'Active',
  missionsCompleted: 'Completed',
  /** The fold of missions and unlock steps in lands not reached yet — `n` rows inside. */
  missionsLater: (n: number): string => `Later lands · ${n}`,
  /** Appended to a still-locked biome's Journal header ("Highlands — 0 of 3 · locked"). */
  lockedSuffix: ' · locked',
  /** The line on a research card whose study opens a land and is waiting for Start (`land` = its display name). */
  studyWaiting: (land: string): string => `Opens the ${land}. Only catches after you start it count.`,
  // §4.3 — the CENSUS REFRAME (the journal as a naturalist's record-that-matters, not a
  // collection score). Copy + light display only; the honest `status` SENTENCES are untouched —
  // only the FRAME around them shifts. IMPLIED meaning: the words below never state "care", they
  // just frame the honest facts as field-work.
  /** The journal header counter word — "X of N recorded" (was "found"; a record, not a tally). */
  recordedWord: 'recorded',
  /** The species-card status LABEL — a field-note observation (was "Status", a system field). The
   *  honest sentence after it is unchanged; this just lets the fact read as a note, not a stat. */
  statusLabel: 'In the wild',
  /** A fully-studied biome reads as COMPREHENSION, not a perfect score — "Coast — known" replaces
   *  "Coast — 5 of 5" once every species is recorded (you've come to KNOW the place). */
  biomeKnown: 'known',
  /** The undiscovered-slot line — "Not yet recorded" (was "Not yet found"; the record vocabulary). */
  notYetRecorded: 'Not yet recorded',
  /** The journal card's fold: the field note and every section below the at-a-glance facts. */
  cardMore: 'Field notes',
} as const;

/** Copy for the §17.1 "Reach new lands" unlock-legibility block — the naturalist
 *  voice (a field journal, not a system toast). The set→biome relationship made
 *  legible: complete a biome's missions → reach the next. */
export const UNLOCK_COPY = {
  blockHeader: 'Reach new lands',
  /** In progress: complete the set to reach the target biome. */
  toReach: (setName: string, targetName: string): string =>
    `Complete the ${setName} missions to reach the ${targetName}`,
  /** §4.1c: an ADDITIONAL research-challenge requirement on an escalated gate — shown
   *  so a knowledge-gate is never silent. ✓ when done, + when still required. */
  andResearch: (title: string, done: boolean): string => `${done ? '✓' : '+'} the “${title}” research`,
  /** §4.1.4 R2 — the research PROJECT an escalated gate is WRAPPED in, with its state, so
   *  the research step is never a silent wall: ✓ when complete, "start it" when not begun,
   *  else its live progress. */
  andResearchProject: (name: string, started: boolean, progress: number, count: number, completed: boolean): string =>
    completed
      ? `✓ the “${name}” research`
      : !started
        ? `+ start the “${name}” research`
        : `+ the “${name}” research (${progress}/${count})`,
  /** Already earned: a quiet ✓ of the path walked. */
  opened: (targetName: string): string => `✓ The ${targetName} lies open`,
} as const;

/**
 * Day-night cycle. The cycle length is one full loop through dawn -> day ->
 * dusk -> night; each phase's START is a fraction of the cycle [0, 1). Dawn and
 * dusk are deliberately SHORT (the crepuscular windows) and day/night long.
 */
export const TIME = {
  /** Full day-night cycle length, seconds. */
  cyclePeriodSec: 120,
  /** Phase start fractions of the cycle, ascending. dawn starts at 0. */
  dayStart: 0.15,
  duskStart: 0.5,
  nightStart: 0.65,
} as const;

// ===========================================================================
// Species
// ===========================================================================

/** Every catchable species id. Phase 4 seeds only the Meadow's tier-1 roster;
 *  locked biomes get their species as they unlock in later PRs. */
export type SpeciesId =
  | 'fieldmouse'
  | 'rabbit'
  | 'quail'
  | 'hedgehog'
  // Woodland (tier 2 — rarer / faster / warier than the Meadow roster).
  | 'redsquirrel'
  | 'robin'
  | 'badger'
  | 'roedeer'
  // Wetland (tier 3 — the hardest lowland roster).
  | 'mallard'
  | 'frog'
  // Highlands (tier 4 — alpine high-tops, the hardest roster of all).
  | 'ptarmigan'
  | 'mountainhare'
  | 'dotterel'
  // Riverbank (§4.2, tier 4-5 — flowing water; the dip-net's biome via the water vole).
  | 'reedbunting'
  | 'watervole'
  | 'greywagtail'
  | 'dipper'
  // Riverbank fish-eaters (§4.1.5 — the FISH diet; the apex catches).
  | 'kingfisher'
  | 'otter'
  // Coast (§4.2, tier 4-5 — the sea; the fish-diet synergy + the apex grey seal).
  | 'linnet'
  | 'brentgoose'
  | 'turnstone'
  | 'herringgull'
  | 'greyseal'
  // Moor (§4.2, the 1st BRANCHED biome — heather upland; honest declining ground-nesters).
  | 'twite'
  | 'stonechat'
  | 'redgrouse'
  | 'curlew'
  | 'reddeer'
  // Pine Forest (§4.2, the 1st CLOSED/dense biome — old boreal pinewood; the conservation stakes).
  | 'crossbill'
  | 'coaltit'
  | 'crestedtit'
  | 'capercaillie'
  | 'pinemarten'
  // Cave (§4.2, the always-dark biome — bats + the underground eel; activityWindow:'any').
  | 'pipistrelle'
  | 'daubentonbat'
  | 'longearedbat'
  | 'horseshoebat'
  | 'eel'
  // Tidal/Saltmarsh (§4.2, the 5th SHELLFISH diet — honest estuary waders; the oystercatcher home).
  | 'dunlin'
  | 'oystercatcher'
  | 'redshank'
  | 'avocet'
  | 'knot'
  // Alpine/Montane (§4.2, the difficulty CEILING — honest climate-pressured summit specialists, no raptor).
  | 'snowbunting'
  | 'meadowpipit'
  | 'wheatear'
  | 'goldenplover'
  | 'ringouzel'
  // §hedgerow — the CONNECTOR's edge specialists (single-biome; they exist where two habitats meet).
  | 'bankvole'
  | 'harvestmouse'
  | 'yellowhammer'
  | 'whitethroat'
  // §hedgerow — the HAZEL COPSE (the remnant the corridor reaches): the load-bearing dormouse + a warbler.
  | 'dormouse'
  | 'blackcap'
  // §migration — the ESTUARY migration hub. DRAMATIC Arctic-flyway winter visitors (the clouds-in-winter
  // cast) + load-bearing year-round RESIDENTS (the lone summer stragglers who hold the bare mudflat).
  | 'bartailedgodwit'
  | 'greyplover'
  | 'wigeon'
  | 'pintail'
  | 'sanderling'
  | 'shelduck'
  | 'ringedplover'
  // §desert — the Sonoran roster (the day-active few + the nocturnal/crepuscular cast)
  | 'cactuswren'
  | 'roadrunner'
  | 'deserttortoise'
  | 'jackrabbit'
  | 'cottontail'
  | 'kangaroorat'
  | 'kitfox'
  // §savanna — the African savanna roster (real co-occurring Serengeti fauna: the apex + the grazing herds)
  | 'lion'
  | 'zebra'
  | 'wildebeest'
  | 'gazelle'
  | 'giraffe'
  | 'elephant'
  | 'ostrich';

/** Rarity/difficulty tier: 1 = common, slow, forgiving … higher = rarer,
 *  faster, warier. The Meadow is all tier 1. */
export type Tier = 1 | 2 | 3 | 4 | 5 | 6; // §4.2 — Tidal sits past the tier-5 Coast (shakeCountForTier clamps)

/** CJ2 gait archetypes — the procedural locomotion the renderer plays per species.
 *  WALK (low quick scuttle), HOP (arc'd bound + land-squash), BIRD (mostly still + quick
 *  darts), SWIM (smooth low glide — a runtime override when an animal is inWater). The
 *  player uses the CHARACTER_JUICE 'walk' profile (CJ1). Pure DATA — the sim never reads it. */
export type GaitKind = 'walk' | 'hop' | 'bird' | 'swim';

/** Bait types = animal diets. The right bait for a species' diet calms it and
 *  lures it closer; the wrong bait does nothing (the diet-learning mechanic).
 *  `fish` (§4.1.5) is the 4th diet — RESEARCH-GATED (the kingfisher + otter eat it). */
export type BaitId = 'seeds' | 'greens' | 'insects' | 'fish' | 'shellfish' | 'meat';

/**
 * Static definition of one species. The two axes the design keeps INDEPENDENT:
 *  - `spawnWeight` is the RARITY axis (how often it appears), and
 *  - `baseCatchRate` is the catch-DIFFICULTY axis (how hard it is once found).
 * They are deliberately NOT collapsed into one number. `baseCatchRate` is
 * reserved for PR #5 (the catch loop) — it's typed here so the table shape is
 * stable, but nothing reads it yet.
 */
export interface SpeciesDef {
  id: SpeciesId;
  displayName: string;
  /** Home biome — the only biome this species spawns in. */
  biome: BiomeId;
  /** RARITY: relative weight in the spawn lottery (higher = more common). */
  spawnWeight: number;
  /** Flee speed when startled, world units/sec (kept below the player's top
   *  speed so tier-1 animals are catchable on foot once catching lands). */
  baseFleeSpeed: number;
  /** How close the player can get before the animal bolts, world units. */
  detectionRadius: number;
  /** Which day phase this species is active in (ANY = all hours). */
  activityWindow: ActivityWindow;
  /** CJ2 — the species' LAND gait archetype (a pure DATA tag; only the renderer reads it,
   *  to pick the procedural gait — WALK scuttle / HOP bound / BIRD dart). The SWIM gait is a
   *  runtime override when the animal is inWater; flee is a runtime speed modifier. */
  gait: GaitKind;
  tier: Tier;
  /** CATCH DIFFICULTY — the base [0,1] catch chance before tool / proximity /
   *  bait / biome modifiers (the catch loop, PR #5). INDEPENDENT of spawnWeight. */
  baseCatchRate: number;
  /** Diet — the bait type that calms + lures this species (wrong bait = no-op). */
  bait: BaitId;
  /** Render tint, 0xRRGGBB. */
  color: number;
  /** Visual size (cube side), world units — smaller animals read as smaller. */
  size: number;
  /** Short, accurate "did you know" line for the Field Journal card. Written as
   *  CONFIRMATION of what play taught (§5), not a front-loaded lecture. */
  profile: string;
  /** Nets & Gear slice W — this species FLEES TOWARD WATER (a leap into the pond),
   *  not straight away (frog only). Real behaviour (P5); it puts the animal out of the
   *  hand net's reach over water — the lateral condition the dip-net (B1) answers.
   *  Omitted/false = flees straight away from the player (unchanged). */
  fleesToWater?: boolean;
  /** §4.6 D1b — SEASONAL EMPHASIS: a genuinely-migratory species' phenology tag, selecting its spawn-
   *  ABUNDANCE curve (SEASONAL_ABUNDANCE). ⚠️ Omitted = a RESIDENT (flat 1.0 every season — most of the
   *  roster). The season weights ABUNDANCE only, NEVER eligibility — a tagged species is still findable
   *  (abundance > 0) in every season; nothing is ever season-gated. */
  seasonTag?: SeasonalTag;
}

/** Deterministic iteration order over the species table. */
export const SPECIES_ORDER: readonly SpeciesId[] = [
  'fieldmouse',
  'rabbit',
  'quail',
  'hedgehog',
  'redsquirrel',
  'robin',
  'badger',
  'roedeer',
  'mallard',
  'frog',
  'ptarmigan',
  'mountainhare',
  'dotterel',
  'reedbunting',
  'watervole',
  'greywagtail',
  'dipper',
  'kingfisher',
  'otter',
  'linnet',
  'brentgoose',
  'turnstone',
  'herringgull',
  'greyseal',
  // Moor (§4.2 — the 1st branched biome).
  'twite',
  'stonechat',
  'redgrouse',
  'curlew',
  'reddeer',
  // Pine Forest (§4.2 — the 1st closed/dense biome).
  'crossbill',
  'coaltit',
  'crestedtit',
  'capercaillie',
  'pinemarten',
  // Cave (§4.2 — the always-dark biome).
  'pipistrelle',
  'daubentonbat',
  'longearedbat',
  'horseshoebat',
  'eel',
  // Tidal/Saltmarsh (§4.2 — the 5th SHELLFISH diet).
  'dunlin',
  'oystercatcher',
  'redshank',
  'avocet',
  'knot',
  // Alpine/Montane (§4.2 — the difficulty CEILING).
  'snowbunting',
  'meadowpipit',
  'wheatear',
  'goldenplover',
  'ringouzel',
  // §hedgerow — the connector's edge specialists + the copse remnant.
  'bankvole',
  'harvestmouse',
  'yellowhammer',
  'whitethroat',
  'dormouse',
  'blackcap',
  // §migration — the estuary flyway cast: dramatic winter visitors + the load-bearing residents.
  'bartailedgodwit',
  'greyplover',
  'wigeon',
  'pintail',
  'sanderling',
  'shelduck',
  'ringedplover',
  // §desert — the Sonoran roster
  'cactuswren',
  'roadrunner',
  'deserttortoise',
  'jackrabbit',
  'cottontail',
  'kangaroorat',
  'kitfox',
  // §savanna — the Serengeti roster
  'lion',
  'zebra',
  'wildebeest',
  'gazelle',
  'giraffe',
  'elephant',
  'ostrich',
];

/**
 * Richer field-guide knowledge per species (§4.1a) — a PARALLEL reference table,
 * kept SEPARATE from SpeciesDef (gameplay tuning). Pure data; the journal card pulls
 * it open. The `fieldNote` is the hero: the naturalist-gaze SYNTHESIS that connects
 * WHEN + WHAT-IT-EATS + WHERE + BEHAVIOUR into "so look there, then" — teaching the
 * SYSTEM, not listing facts (P2). `status` is real but HOPEFUL — what helps the
 * animal thrive, never preachy or grim. (habitat/diet/activity are derived from
 * SpeciesDef; `profile` stays the fun-fact.)
 */
export interface SpeciesInfo {
  fieldNote: string;
  behaviour: string;
  status: string;
  /** A DEEPER field note revealed once the species' research project is complete (the
   *  §4.1.4 journal-layer reward — "research an animal, learn more about it"). Optional;
   *  shown on the dex card ONLY when unlocked (purely additive, no balance touch). */
  researchNote?: string;
}

export const SPECIES_INFO: Record<SpeciesId, SpeciesInfo> = {
  fieldmouse: {
    fieldNote:
      'A round-the-clock seed-eater of the meadow — the field mouse forages day and night among the grass stems for seeds and grain. There is no wrong hour to find one in the long grass.',
    behaviour:
      'Darts in quick bursts between cover with its cheeks stuffed with seeds, climbing grass stalks and tunneling runways through the thatch.',
    status: 'Common and thriving — meadows and field margins full of seeding grasses keep mice everywhere.',
    researchNote:
      'Field study: active in short bursts around the clock rather than by day or night, the field mouse caches seeds in scattered larders and can find its way home across surprising distances. A female may raise several litters between spring and autumn — the engine the meadow runs on.',
  },
  rabbit: {
    fieldNote:
      'A grazer of the open meadow — the rabbit crops grass and clover at all hours, never far from a burrow. Scan the short turf near hedges and banks.',
    behaviour:
      'Feeds in the open but bolts for the burrow at the first alarm, thumping a hind foot to warn the others; busiest at dawn and dusk.',
    status: 'Very common — rabbits breed quickly, and a meadow with banks to dig in suits them well.',
  },
  quail: {
    fieldNote:
      'A dawn seed-eater hidden in the meadow grass — the quail creeps through tall cover at first light, picking up seeds and small insects. Look low at dawn.',
    behaviour:
      'Stays on the ground, running through the grass rather than flying; its three-note call carries far before sunrise.',
    status: 'A summer visitor — quail do best where meadows are left tall and uncut for them to hide and feed.',
  },
  hedgehog: {
    fieldNote:
      'A dusk insectivore of the meadow edge — the hedgehog snuffles out beetles, worms and slugs as evening falls. Watch the long grass at dusk.',
    behaviour:
      'Roams at night by smell; when startled it curls into a spiny ball, trusting its roughly 5,000 spines over running.',
    status: 'Once common, now declining — it needs messy hedges and gaps between gardens to roam and feed.',
    researchNote:
      'Field study: a hedgehog ranges over a mile a night and hibernates from November, its heartbeat dropping from ~190 to ~20 beats a minute. The spines are modified hairs — about 7,000 on an adult, each lasting a year before it drops and regrows.',
  },
  redsquirrel: {
    fieldNote:
      'A daytime seed-eater of the treetops — the red squirrel works the woodland canopy by day for seeds, nuts and pine cones. Look up among the branches in daylight.',
    behaviour:
      'Leaps between branches using its bushy tail for balance, and buries caches of seeds to dig up through the winter.',
    status: 'Rare and protected — red squirrels hold on where conifer woods give them seeds and space of their own.',
  },
  robin: {
    fieldNote:
      'A dawn insect-hunter of the woodland floor — the robin watches from low perches at first light, dropping to snatch grubs and worms. First light, low among the trees.',
    behaviour:
      'Bold and curious, it follows digging animals to grab disturbed insects, and sings to defend its patch all year round.',
    status: 'Common and thriving — robins do well in woods, hedges and gardens alike.',
  },
  badger: {
    fieldNote:
      'A night-digging insectivore of the deep woodland — the badger emerges after dark to root out earthworms and grubs. A creature of the night, near its sett among the trees.',
    behaviour:
      'Lives in family groups in a sett of tunnels, following the same well-worn paths each night with its nose to the ground.',
    status: 'Common but shy — badgers thrive where old woods give them undisturbed ground to dig their setts.',
  },
  roedeer: {
    fieldNote:
      'A dusk browser of the woodland clearings — the roe deer steps out as the light fades to feed on leaves, shoots and brambles. Watch the clearing edges at dusk.',
    behaviour:
      'Browses delicately at the wood’s edge, freezing at any sound before bounding away with a sharp bark of alarm.',
    status: 'Common and increasing — roe deer thrive where woodland meets open ground.',
  },
  mallard: {
    fieldNote:
      'A daytime dabbler of the open water — the mallard up-ends in the shallows by day for water plants and seeds. Out on the wetland, in daylight.',
    behaviour:
      'Tips tail-up to feed underwater without diving; the green-headed drake and the streaky brown duck pair up on the water.',
    status: 'Very common — mallards are at home on almost any pond, lake or wetland.',
  },
  frog: {
    fieldNote:
      'A dawn insectivore of the water’s edge — the common frog waits in the shallows at first light, hunting insects, slugs and worms. Look low along the wetland margins as the sun comes up.',
    behaviour:
      'Sits motionless, then ambushes with a flick of its long sticky tongue; one powerful leap carries it back to the safety of the water.',
    status: 'Common but sensitive — frogs breathe through their skin, so clean ponds and wetlands keep them thriving.',
  },
  ptarmigan: {
    fieldNote:
      'A daytime plant-eater of the high tops — the rock ptarmigan picks at shoots, buds and berries by day, higher up the mountain than almost any other bird. Look on the open ground, in daylight.',
    behaviour:
      'Relies on camouflage over flight, sitting tight until almost stepped on; it turns from speckled brown to pure white for the winter.',
    status: 'Doing well on the high tops — ptarmigan thrive where the mountains stay cold and wild.',
  },
  mountainhare: {
    fieldNote:
      'A dusk grazer of the high moor — the mountain hare crops heather and grasses as the light fades on the open tops. Watch the slopes at dusk.',
    behaviour:
      'Rests in a shallow scrape by day and feeds at dusk and dawn; it can bound away faster than almost anything on the hill, and turns blue-gray then white in winter.',
    status: 'At home on the high moor — mountain hares thrive where heather is managed and cold winters favor their pale coat.',
  },
  dotterel: {
    fieldNote:
      'A daytime insect-hunter of the highest tops — the dotterel picks insects and spiders from the bare stony ground by day, on the very roof of the hills. Look on the open summits, in daylight.',
    behaviour:
      'Unusually tame, it lets you come close; and unusually, the brighter female leaves the duller male to sit on the eggs and raise the chicks.',
    status: 'A rare summer visitor — dotterel nest only on the highest, wildest ground, which keeps them safe and undisturbed.',
  },
  reedbunting: {
    fieldNote:
      'A seed-eater of the reedy riverbank — the reed bunting works the wet margins for seeds (and insects in summer). Look low among the reeds by day.',
    behaviour:
      'The male wears a black head and a white collar, and sings a simple scratchy song from a swaying reed stem.',
    status: 'Doing well where riverbanks and wet farmland keep their reeds and rough, seeding margins.',
  },
  watervole: {
    fieldNote:
      'A bankside grazer of slow, clear rivers — the water vole crops waterside grasses, reeds and sedges along the bank. Watch the green margins by day.',
    behaviour:
      'At the first alarm it dives off the bank into the water with a loud “plop” and swims for cover.',
    status: 'One of the fastest-declining mammals anywhere — but where clean banks are kept safe from American mink, the water vole bounces back.',
  },
  greywagtail: {
    fieldNote:
      'An insect-hunter of fast water — the grey wagtail snaps up insects along stony river edges by day.',
    behaviour:
      'It bobs its long tail constantly on the midstream rocks; despite the name, it flashes vivid lemon-yellow underneath.',
    status: 'At home on clean, fast rivers — it spreads wherever the water runs clear and insect-rich.',
  },
  dipper: {
    fieldNote:
      'A streambed hunter of fast rivers — the dipper prises caddis and mayfly larvae from the riverbed by day.',
    behaviour:
      'The only songbird that swims — it walks UNDERWATER against the current, then bobs on a midstream rock, white bib flashing.',
    status: 'A sign of clean water — dippers thrive only where fast rivers stay unpolluted and full of insect life.',
  },
  kingfisher: {
    fieldNote:
      'A fish-hunter of the open river — the kingfisher watches from a low branch by day, then plunges to spear a small fish.',
    behaviour:
      'An electric-blue arrow: it sits dead still, then dives head-first into the water and is back on its perch in a flash — flying off fast when disturbed.',
    status: 'A jewel of clean rivers — kingfishers thrive wherever the water runs clear and full of small fish.',
  },
  otter: {
    fieldNote:
      'A fish-hunter of the whole river — the otter works the water at dusk for fish. Watch the banks as the light fades.',
    behaviour:
      'A sleek, playful swimmer — at the first alarm it slips into the river and is gone, hunting underwater with whiskers that feel the current.',
    status: 'Back from the brink — otters now thrive again on clean, well-stocked rivers right across the country.',
  },
  // Coast (§4.2) — written soul-AWARE: HONEST conservation status, the real spectrum.
  linnet: {
    fieldNote:
      'A small finch of the coastal scrub and dunes — the linnet picks seeds from low plants by day. Watch the rough ground above the beach.',
    behaviour:
      'Flocks twist and turn together over the dunes; the breeding male flushes rose-pink on the breast and forehead.',
    status: 'In serious decline — the loss of seeding plants on farmland and coast has hit the linnet hard.',
  },
  brentgoose: {
    fieldNote:
      'A small, dark goose of the winter shore — the brent goose grazes eelgrass and saltmarsh by day along the tideline.',
    behaviour:
      'Travels in loose, chattering flocks low over the water; it crops the eelgrass beds that only the shallow coast grows.',
    status: 'Doing well where its eelgrass beds and saltmarshes are protected — a winter visitor in good numbers.',
  },
  turnstone: {
    fieldNote:
      'A stout little shorebird of the tideline — the turnstone flips over seaweed and stones for sandhoppers and small invertebrates by day.',
    behaviour:
      'Works the strandline in busy, restless parties, levering over weed and shells with its short strong bill to grab what hides beneath.',
    status: 'Common on rocky and sandy shores in winter — a hardy, adaptable little traveler.',
  },
  herringgull: {
    fieldNote:
      'A big, bold gull of the coast — the herring gull takes fish and scavenges the shore by day.',
    behaviour:
      'Loud and clever, it patrols the tideline and harbors; the pink-legged adult drops shellfish onto rocks to crack them.',
    status: 'Surprisingly, a bird in serious decline — the bold “town gull” masks a real fall in wild seabird colonies.',
  },
  greyseal: {
    fieldNote:
      'A fish-hunter of the open sea — the grey seal hauls out on the rocks by day and hunts fish offshore.',
    behaviour:
      'Curious and powerful; at the first alarm it slides off the rocks into the sea and is gone, hunting underwater on a single long breath.',
    status: 'A conservation success — strong protection has brought the grey seal back from the brink.',
  },
  // Moor (§4.2) — the 1st BRANCHED biome; HONEST conservation status, the real upland spectrum.
  twite: {
    fieldNote:
      'The moorland linnet — a small upland finch that picks seeds from low moorland plants by day. Watch the rough heather and grass for restless little flocks.',
    behaviour:
      'A streaky brown finch with a pink rump and a nasal “tweet” call; it flocks over the open moor and nests low in the heather.',
    status: 'In serious decline — the twite has lost the seeding plants of the hay meadows and rough ground it depends on.',
  },
  stonechat: {
    fieldNote:
      'The gorse-top sentinel — the stonechat hawks insects from a low perch over the heath by day. Look for it bobbing on the tallest sprig.',
    behaviour:
      'It scolds with a hard “tac-tac” like two stones knocked together; the male wears a black head, white collar and a burnt-orange breast.',
    status: 'A genuine recovery story — the stonechat is doing well, spreading back across the heaths and moors.',
  },
  redgrouse: {
    fieldNote:
      'The bird of the heather — the red grouse crops young heather shoots by day, a grouse of the open moor. Watch the open ground at your feet.',
    behaviour:
      'It bursts up underfoot with a loud “go-back, go-back, go-back”, then glides low on stiff wings; the male flashes a red comb over each eye.',
    status: 'A grouse of the managed moor — its fortunes rise and fall with how the heather uplands are kept.',
  },
  curlew: {
    fieldNote:
      'The voice of the moor — the curlew probes the soft ground for insects and worms by day with its long downcurved bill. Its bubbling call IS the upland spring.',
    behaviour:
      'One of the largest shorebirds, streaky brown with a huge sickle bill; it rises with a haunting rippling cry and circles wide over its nesting ground.',
    status: 'Near-threatened and falling fast — and these uplands are a global stronghold, so the curlew is the upland’s biggest single stake.',
  },
  reddeer: {
    fieldNote:
      'The monarch of the moor — the red deer grazes grasses, heather and shoots over the open hill by day. The largest wild land mammal of these hills.',
    behaviour:
      'It moves in wary herds and freezes at the faintest scent before flowing away over the slope; the autumn stag roars across the glen and carries great branching antlers.',
    status: 'A success with caveats — red deer have recovered so well that in places there are now too many for the hill to bear.',
  },
  // Pine Forest (§4.2) — the old boreal pinewood; HONEST status, the real boreal-forest stakes.
  crossbill: {
    fieldNote:
      'A chunky finch of the pine tops — the crossbill prises seeds from conifer cones by day with its crossed bill. Listen for the “chip-chip” of a feeding flock overhead.',
    behaviour:
      'Its uniquely crossed mandibles lever the cone scales apart; the male is brick-red, the female olive-green, and they wander the forest wherever the cones are ripe.',
    status: 'A nomadic specialist of the conifer forests — the red crossbill wanders the northern woods wherever the cone crop is rich. Common, but ever on the move.',
  },
  coaltit: {
    fieldNote:
      'A tiny restless tit of the conifers — the coal tit takes seeds and insects from the pine needles by day, often hanging upside-down at the twig-tips.',
    behaviour:
      'The smallest of the tits, with a black cap and a white nape-patch; it hoards seeds in bark crevices and flits ceaselessly through the canopy.',
    status: 'Doing well — the coal tit is a common, adaptable bird at home in conifer woods across the country.',
  },
  crestedtit: {
    fieldNote:
      'A pinewood specialist — the crested tit gleans insects and spiders from the old pines by day, working the trunks and the mossy boughs.',
    behaviour:
      'It wears a small speckled crest and trills a soft purring call; it nests in rotten pine stumps, so it needs old, untidy forest to thrive.',
    status: 'Restricted and special — the crested tit clings to old conifer forests, tied to mature stands with the rotten stumps it needs to nest.',
  },
  capercaillie: {
    fieldNote:
      'The giant of the forest — the capercaillie crops pine shoots and blaeberry on the woodland floor by day. A turkey-sized grouse, the soul of the old pinewood.',
    behaviour:
      'The huge black male fans his tail and gurgles a strange clicking song at his spring lek; he can burst up through the canopy on thunderous wings.',
    status: '⚠️ On the brink across much of its range — local populations have crashed to a few hundred birds, lost from whole forests. The pinewood’s biggest stake.',
  },
  pinemarten: {
    fieldNote:
      'A cat-sized climber of the pines — the pine marten hunts through the canopy and takes berries from the forest floor by day. Look for it bounding between the trunks.',
    behaviour:
      'Lithe and chestnut-brown with a cream throat-bib, it dens in old trees and is an agile climber; berries are a real staple of its varied diet.',
    status: 'A genuine recovery — protected at last, the pine marten is spreading back through the forests after a century of persecution.',
  },
  // Cave (§4.2) — the always-dark biome; HONEST status, the real underground stakes. In the cave's
  // endless dark these creatures keep no surface hours — they are abroad at any time (a place OUTSIDE
  // the day's cycle).
  pipistrelle: {
    fieldNote:
      'A tiny bat of the cave roosts — the pipistrelle flits after midges and gnats in the dark, at any hour. The endless underground night keeps it on no surface clock.',
    behaviour:
      'Small enough to fit in a matchbox, it hunts on fast, jerky wingbeats, catching hundreds of insects an hour by echolocation — a stream of clicks too high for us to hear.',
    status: 'Doing well — the common pipistrelle is the most numerous bat, at home in caves, roofs and trees alike.',
  },
  daubentonbat: {
    fieldNote:
      'The water bat — Daubenton’s bat trawls insects from just above the underground pool, scooping them off the surface with its feet and tail. Abroad at any hour in the dark.',
    behaviour:
      'It skims low and level over still water like a tiny hovercraft, gaffing mayflies and midges off the surface; it roosts in caves and under bridges.',
    status: 'Stable and widespread — Daubenton’s bat does well wherever clean water and roost caves meet.',
  },
  longearedbat: {
    fieldNote:
      'The whispering bat — the brown long-eared bat gleans moths and insects straight off the cave walls and leaves, its enormous ears drinking the faintest sound. Active any hour.',
    behaviour:
      'Its ears are nearly as long as its body (curled away at rest); it flies slow and hovering, listening for the rustle of prey rather than shouting echolocation.',
    status: 'Widespread but sensitive — the long-eared bat needs undisturbed roosts, and it suffers where old caves and buildings are lost.',
  },
  horseshoebat: {
    fieldNote:
      'The hanging sentinel — the greater horseshoe bat roosts wrapped in its wings in the deep cave, hawking beetles and moths in the dark. It keeps no day or night.',
    behaviour:
      'It echolocates through its strange horseshoe-shaped nose-leaf and hangs in the open (not crammed in crevices); a few warm caves hold almost the whole population.',
    status: '⚠️ Rare and strictly protected — the greater horseshoe has lost most of its range, hanging on in a handful of scattered caves. A real stake.',
  },
  eel: {
    fieldNote:
      'A mystery of the dark water — the European eel hunts the underground pool for small fish and creatures at any hour, a serpentine shadow in the black.',
    behaviour:
      'Born in the far-off Sargasso Sea, it drifts thousands of miles to rivers and caves, then one day slips back across the whole Atlantic to spawn and die — no one has ever seen it breed.',
    status: '⚠️ Critically endangered — the European eel has crashed by over 90%, and its long secret journey makes it desperately hard to protect.',
  },
  // Tidal/Saltmarsh (§4.2) — HONEST status; the real estuary-wader stakes (declines) + the avocet recovery.
  dunlin: {
    fieldNote:
      'The commonest small shorebird of the mud — the dunlin probes the wet flats for tiny worms and insects by day, in restless feeding flocks. Watch the tideline.',
    behaviour:
      'A sparrow-sized shorebird with a slightly down-curved bill; great flocks wheel low over the estuary as one, flashing dark-then-pale, a black belly-patch in summer.',
    status: 'Common on the winter mud, but declining as a breeder where the wet uplands and marshes it nests on are drained.',
  },
  oystercatcher: {
    fieldNote:
      'The pied “sea-pie” — the oystercatcher hammers and prises open cockles and mussels with its stout orange bill by day. The bird of the cockle beds, home at last.',
    behaviour:
      'Boldly black-and-white with a long carrot-orange bill and a loud piping “kleep”; it learns either to hammer shells open or to stab them, a skill passed from parent to chick.',
    status: 'A species of conservation concern, in recent decline — fewer cockle beds and disturbed shores have pushed this noisy familiar shorebird down.',
  },
  redshank: {
    fieldNote:
      'The sentinel of the marsh — the redshank picks worms and small creatures from the saltmarsh creeks by day on its bright orange-red legs. The first to cry the alarm.',
    behaviour:
      'It springs up calling shrilly at any intruder (why wildfowlers cursed it as “the warden of the marsh”), flashing white wing-bars as it goes.',
    status: 'Declining fast — the redshank is losing ground as saltmarsh is squeezed between the sea-wall and the rising tide.',
  },
  avocet: {
    fieldNote:
      'The elegant up-curved bill — the avocet sweeps its slender bill side-to-side through the shallow brackish water, sifting tiny shrimps and insects by day.',
    behaviour:
      'Striking black-and-white with long blue-gray legs; it sweeps the water like a scythe and fiercely mobs anything that nears its nest on the open mud.',
    status: 'A conservation success — once locally extinct as a breeder, the avocet returned by itself and recovered so well it became a symbol of wildlife conservation.',
  },
  knot: {
    fieldNote:
      'The smoke over the mudflats — the knot probes the estuary mud for tiny shellfish and molluscs by day, in flocks tens of thousands strong. The shore’s great spectacle.',
    behaviour:
      'A dumpy gray shorebird that gathers in vast tight flocks, wheeling and twisting as one smoke-like cloud over the falling tide; it flies from the high Arctic to winter here.',
    status: '⚠️ Near-threatened and declining — the knot depends on a handful of estuaries, so the loss of any one of them hits the whole flyway.',
  },
  // Alpine/Montane (§4.2) — HONEST status; the real summit stakes: a fauna squeezed upward by a warming
  // climate with NOWHERE HIGHER to go. The tame snow bunting is the floor; the wary ring ouzel the apex.
  snowbunting: {
    fieldNote:
      'The snowflake of the summit — the snow bunting picks seeds from the bare scree by day, so confiding it will feed at a walker’s feet. The highest-nesting bird of these mountains.',
    behaviour:
      'A white-winged little bunting that flickers over the boulders like blown snow; almost tame on the tops, it barely lifts as you approach — it has learned no fear up here.',
    status: '⚠️ A tiny, vulnerable summit population — a handful of pairs cling to the very highest tops, and as the snowline retreats there is nowhere higher for them to go.',
  },
  meadowpipit: {
    fieldNote:
      'The small streaked bird of the open hill — the meadow pipit flits low over the grass and rock by day, taking insects. The background life of every summit.',
    behaviour:
      'A slight brown-streaked pipit that rises with a thin “seep-seep” and parachutes down in song-flight; restless, never still for long on the bare ground.',
    status: 'Still common and widespread on the high ground — the summit’s steady background bird, though slowly declining on lower moors.',
  },
  wheatear: {
    fieldNote:
      'The bobbing white-rump of the stony tops — the northern wheatear flicks between boulders after insects by day, a long-haul migrant up from Africa for the brief hill summer.',
    behaviour:
      'A neat gray-and-buff chat that bounds along the ground and bobs on a rock, flashing a bright white rump as it flies; it nests deep in the scree and rabbit burrows.',
    status: 'A widespread summer migrant of the high tops, but declining — one of the long-distance travelers being squeezed at both ends of its journey.',
  },
  goldenplover: {
    fieldNote:
      'The haunting whistle of the high plateau — the golden plover takes insects from the open tops by day, spangled gold and black, wary and far-carrying of voice.',
    behaviour:
      'A trim spangled plover that stands sentinel on a hummock and runs-and-stops over the bare ground; it whistles a mournful single note and slips away long before you near.',
    status: '⚠️ Declining as a breeder — the golden plover is being pushed off the warming southern tops, its high-ground nesting squeezed upslope into ever less space.',
  },
  ringouzel: {
    fieldNote:
      'The shy “mountain blackbird” of the crags — the ring ouzel works the steep gullies for insects and berries by day, a white crescent on its breast. The wariest bird of the tops.',
    behaviour:
      'A dark blackbird-like thrush with a pale gorget that keeps to the broken crags, flushing far ahead with a hard “tac-tac” and a wild chattering song — gone before you close the gap.',
    status: '⚠️ Declining sharply — the ring ouzel is a climate-and-disturbance casualty, retreating up the warming hills with the bare crags it needs running out beneath it.',
  },
  // §hedgerow — the CONNECTOR roster. The status notes carry the honest fragmentation stakes: hedgerows
  // are a Priority Habitat much in poor condition, and the dormouse is a flagship of CONNECTIVITY itself.
  bankvole: {
    fieldNote:
      'The red-brown vole of the hedge bottom works the dense bramble and bank for seeds, nuts and berries by day or night — rarely showing in the open. Look low, where the cover is thickest.',
    behaviour:
      'A blunt-faced, chestnut vole that stays in the tangle, scurrying along runs worn through the leaf-litter and freezing at a footfall before vanishing into the roots.',
    status: 'Common and adaptable — the bank vole holds on wherever a thick hedge or woodland edge survives, a quiet measure of whether the cover is still there.',
  },
  harvestmouse: {
    fieldNote:
      'One of the world’s smallest rodents climbs the tall stems of the hedge and field-margin by day and night, gripping with its tail and gleaning seeds and insects — search the grass-heads and the woven nests slung among them.',
    behaviour:
      'A tiny golden mouse that runs the upper stalks like a trapeze, curling its prehensile tail round a stem and building a tennis-ball nest of woven grass a hand’s width up.',
    status: '⚠️ Declining — the harvest mouse needs tall, undisturbed grass margins and thick hedges; tidy farming and lost field-edges have thinned it across much of its range.',
  },
  yellowhammer: {
    fieldNote:
      'The lemon-headed bunting sings from the hedge-top through the summer and drops to stubble and spilt grain in winter — watch the highest sprays along the corridor by day.',
    behaviour:
      'A bright male sings the same wheezy phrase from a prominent spray for hours; in winter they flock to seed-rich field edges, flushing along the hedge in a loose yellow scatter.',
    status: '⚠️ In serious decline — the yellowhammer has fallen sharply with the loss of winter stubble and hedgerow seed; it’s a headline casualty of farmland change.',
  },
  whitethroat: {
    fieldNote:
      'A scratchy-songed scrub warbler bounces up from the bramble to sing, then dives back in — find it by day along the densest, most tangled stretch of the hedge.',
    behaviour:
      'Restless and skulking, it cocks its tail and scolds from cover, then makes a short dancing song-flight before dropping back; a summer migrant all the way from the Sahel.',
    status: 'Recovered — the whitethroat crashed in the 1969 Sahel drought and has since rebuilt, a reminder that fates here are tied to habitats a continent away.',
  },
  dormouse: {
    fieldNote:
      'The golden sleeper of the hazel coppice opens a hazelnut with a neat round hole and travels ONLY along connected hedges — it won’t cross open field, so the corridor IS its lifeline. A night animal.',
    behaviour:
      'It moves through the canopy by night, rarely touching the ground, and curls into a tight torpid ball through cold spells and the long winter hibernation — slow to find, never chased.',
    status: '⚠️ Vulnerable and declining — a flagship for HABITAT CONNECTIVITY: as hedges are grubbed out and copses cut off, dormouse populations wink out one isolated wood at a time.',
  },
  blackcap: {
    fieldNote:
      'A rich fluty warbler — “the northern nightingale” — sings from the coppice and scrub by day, taking insects in summer and berries in autumn. Listen for the song deep in the stand.',
    behaviour:
      'The gray male wears a black cap (the female’s is chestnut); it sings a clear rising phrase from cover and increasingly stays to winter here on garden berries and feeders.',
    status: 'Increasing — the blackcap is spreading and now winters here in growing numbers, one of the clearer winners as the climate warms.',
  },
  // §migration — the ESTUARY roster. The status prose carries the honest shorebird-decline stakes: the
  // estuary is a STOPOVER on the East Atlantic Flyway, not a home; stopover loss, reclamation and coastal
  // squeeze (sea-level rise pinning the mud against hard sea-walls) run down the whole chain.
  bartailedgodwit: {
    fieldNote:
      'A long, slightly up-tilted bill probes the open mud deep for lugworms and shellfish by day. The headline migrant of the flats — find it among the winter throng on the bare estuary.',
    behaviour:
      'A tall, long-legged shorebird that feeds head-down across the falling tide, then gathers into great roosts as the water returns — wary, and quick to lift in a wheeling pack.',
    status: '⚠️ Near-threatened — the bar-tailed godwit flies in from the Arctic tundra to winter here; it depends utterly on undisturbed estuary mud, and the flyway’s stopovers are being lost.',
  },
  greyplover: {
    fieldNote:
      'A stocky silver-gray plover that runs, stops and tilts to seize a worm, working the open mud alone and well-spaced by day. A high-Arctic bird, here only in the cold months.',
    behaviour:
      'It feeds by sight in the classic plover run-and-pause, holding a feeding territory on the flat and giving a plaintive three-note whistle; in flight a black “armpit” marks it out.',
    status: 'A high-Arctic breeder that winters on these estuaries — a species of conservation concern; like all the flyway shorebirds it rises or falls with the health of the mud it depends on.',
  },
  wigeon: {
    fieldNote:
      'A grazing duck that crops eel-grass and saltmarsh greens in close-packed rafts, whistling as it goes. Look for the chestnut head and the cream crown out on the flats by day.',
    behaviour:
      'Sociable and restless, wigeon graze the marsh and mud in tight flocks that whirl up together at a disturbance; the drake’s clear “wheeoo” whistle carries across the estuary.',
    status: 'A widespread and numerous winter visitor in internationally important numbers — these estuaries and grazing marshes are a global stronghold, doing well where the flats are protected.',
  },
  pintail: {
    fieldNote:
      'An elegant long-necked dabbling duck that up-ends in the shallow creeks for seeds and small life by day. The drake’s needle tail and chocolate head pick it out among the winter wildfowl.',
    behaviour:
      'A graceful, wary surface-feeder that tips tail-up to reach the bottom of a creek, keeping to the open water and lifting early at any approach — among the shyer ducks of the flats.',
    status: '⚠️ A scarce winter visitor of conservation concern — the pintail gathers at just a few key estuaries, so the loss of any one wintering site bears heavily on the small regional total.',
  },
  sanderling: {
    fieldNote:
      'A small, pale shorebird that chases the wave-edge on twinkling black legs, snatching tiny prey from the wet sand as the water falls back. Watch the tide-line by day for the clockwork runner.',
    behaviour:
      'The most restless of the small shorebirds — it sprints in and out with each wash of the tide in a busy, mechanical run, then bursts up into a fast low flock along the shore.',
    status: 'A long-distance migrant from the high Arctic, wintering on open sandy shores — a species of conservation concern; it needs undisturbed beaches and flats, increasingly squeezed by people and the rising sea.',
  },
  shelduck: {
    fieldNote:
      'A big, boldly pied goose-like duck that sweeps the wet mud bill-down for tiny snails and shellfish by day. A year-round bird of the estuary — present even when the migrants have gone.',
    behaviour:
      'It feeds with a side-to-side scything of the bill across the soft mud, nests in old burrows, and gathers in family parties on the open flat — one of the resident anchors of the estuary.',
    status: 'A resident and widespread estuary breeder — a species of conservation concern; common enough to hold the summer mudflat, but still tied to the health of the intertidal flats it feeds on.',
  },
  ringedplover: {
    fieldNote:
      'A small, neat plover with a black collar and a stubby orange-and-black bill, running and pausing on the shingle and the mud-edge by day. A resident of the shore, here all year round.',
    behaviour:
      'It feeds in the plover run-and-pause and, at the nest, leads an intruder away with a broken-wing display dragged across the open ground; loose flocks gather on the flats in winter.',
    status: '⚠️ A declining resident and passage shorebird — disturbance of its open shingle nesting shores has pushed it onto the red list, even as it holds on along the quieter estuary edges.',
  },
  // §desert — the SONORAN roster (US-framed; the adaptation/nocturnality teaching). DAY-active first
  // (the heat-tolerant few that hold the floored midday), then the crepuscular/NOCTURNAL cast (the night fills up).
  cactuswren: {
    fieldNote:
      'The voice of the desert morning — the cactus wren bustles through the cholla and saguaro by day, gleaning insects and spiders from among the spines. The big, bold bird of the dry scrub.',
    behaviour:
      'It builds bulky football-shaped nests cradled right in the cactus spines, safe from reach; curious and noisy, it scolds with a harsh churring rattle from the highest arm.',
    status: 'Common and at home — the cactus wren thrives across the hot scrub wherever the cholla and saguaro stand.',
  },
  roadrunner: {
    fieldNote:
      'The sprinter of the open desert — the greater roadrunner dashes across the hot ground by day, running down lizards, insects and even snakes on foot. It would far rather run than fly.',
    behaviour:
      'It races on long legs in a flat-out sprint, tail flicking for balance; a ground cuckoo that snaps up whatever it can outrun, from grasshoppers to rattlesnakes.',
    status: 'Doing well — the roadrunner is at home right across the open desert and scrub, a tough, adaptable hunter.',
  },
  deserttortoise: {
    fieldNote:
      'The slow grazer of the desert floor — the desert tortoise crops wildflowers and fresh growth in the cooler hours of the day, then shelters from the worst heat in a burrow it digs itself.',
    behaviour:
      'It spends most of the year underground, out only when the desert is mild; it stores water in its bladder to outlast months of drought, and can live well past fifty.',
    status: '⚠️ Threatened — the desert tortoise has fallen steeply with habitat loss, disease and road deaths; it needs undisturbed desert and its burrows left intact.',
  },
  jackrabbit: {
    fieldNote:
      'The long-eared sprinter of the open desert — the black-tailed jackrabbit feeds on shrubs and grasses at dawn and dusk, resting in a shallow scrape through the heat of the day.',
    behaviour:
      'Its enormous ears shed body heat into the air to keep it cool; flushed, it bounds away in great zigzag leaps, flashing the black stripe up its tail.',
    status: 'Common and adaptable — the jackrabbit thrives across the open desert and scrub, never far from cover to bolt to.',
  },
  cottontail: {
    fieldNote:
      'The gentle grazer of the desert evening — the desert cottontail comes out at dusk to crop grasses and fresh leaves, staying close to the cover of a bush or burrow.',
    behaviour:
      'It freezes stock-still at the first alarm, trusting its sandy coat, then bolts in a low dash for cover, the white scut of its tail bobbing.',
    status: 'Common and thriving — the desert cottontail does well across the dry scrub wherever there is cover to hide in.',
  },
  kangaroorat: {
    fieldNote:
      'The hopper of the desert night — the kangaroo rat bounds across the cool sand after dark on long hind legs, stuffing its cheek pouches with seeds. Long gone underground before the heat of day.',
    behaviour:
      'It leaps like a tiny kangaroo to dodge a strike, drums its feet in warning, and caches scattered larders of seeds; it plugs its burrow by day to hold the cool, damp air in.',
    status: 'Common and thriving — the kangaroo rat is the heartbeat of the desert night, abundant wherever the sand holds seeds.',
  },
  kitfox: {
    fieldNote:
      'The pale hunter of the desert dark — the kit fox slips out after nightfall to hunt kangaroo rats, insects and whatever the cool night offers. The smallest fox of the open desert.',
    behaviour:
      'Huge ears find prey by sound in the dark and shed heat by day; it dens underground against the heat, and is so wary it melts away at the faintest disturbance.',
    status: 'Holding on — the kit fox does well in undisturbed open desert, but loses ground to development and the loss of the burrowing prey it lives on.',
  },
  // §savanna — the SERENGETI roster (US-framed, iconic, accessible: size comparisons + the FOOD-WEB +
  // the great migration). The apex lion over the grazing herds — predator-prey, seen.
  lion: {
    fieldNote:
      'The great hunter of the plains — the lion is the apex predator of the savanna, hunting zebra and wildebeest across the open grass after dark. A big cat the weight of three grown people, it sits at the top of the food web.',
    behaviour:
      'Lions live in family prides and hunt as a team — the lionesses drive the herd while the maned male guards the ground; they rest up to twenty hours a day and hunt in the cool of night.',
    status: '⚠️ Vulnerable — lions have lost most of their range to farms and herders; the great prides hang on in the protected parks, the savanna’s biggest conservation stake.',
  },
  zebra: {
    fieldNote:
      'The striped grazer of the herds — the zebra crops the savanna grass by day in big, watchful herds, rarely far from the wildebeest it travels beside. The size of a small horse, its stripes dazzle the hunting lion.',
    behaviour:
      'No two zebras share the same stripe pattern; they graze in family bands, taking turns to watch for lions, and kick hard with a powerful back leg when cornered.',
    status: 'Doing well where the plains are protected — the zebra is the abundant prey-base of the savanna, moving in great herds with the rains.',
  },
  wildebeest: {
    fieldNote:
      'The marcher of the great migration — over a million wildebeest cross the savanna each year, following the rains to fresh grass by day. A big, bearded grazer, it is the engine of the herd.',
    behaviour:
      'Wildebeest move in enormous columns and calve all at once, so the lions cannot take them all; they swim the flooded rivers en masse — the savanna’s greatest spectacle.',
    status: 'Abundant on the protected plains — the wildebeest’s great migration is one of the wonders of the natural world, and the herds feed the whole savanna food web.',
  },
  gazelle: {
    fieldNote:
      'The sprinter of the open grass — the gazelle nibbles the short savanna grass by day, always ready to bolt. About the size of a medium dog, it springs and zig-zags to outrun the cheetah.',
    behaviour:
      'It “stots” — bouncing high on stiff legs to tell a predator it has been spotted and not to bother chasing; it grazes right out in the open, trusting its speed over any cover.',
    status: 'Common across the plains — the gazelle is fast, alert, and abundant, a key prey for the cheetah and the lion alike.',
  },
  giraffe: {
    fieldNote:
      'The tallest animal on Earth — the giraffe browses the thorny acacia trees by day, reaching leaves no other animal can. As tall as a two-story house, it spots danger right across the plain.',
    behaviour:
      'Its long neck has the very same seven bones as yours, just huge; a longer black tongue strips acacia leaves past the thorns. It drinks rarely, splaying its front legs to reach the water.',
    status: 'Quietly declining — the giraffe has slipped from much of its old range as the savanna is cleared; the gentle giant needs its acacia woodland kept standing.',
  },
  elephant: {
    fieldNote:
      'The giant of the savanna — the African elephant roams by day and night, tearing up grass and stripping trees with its trunk. The biggest land animal alive — heavier than four cars — it shapes the whole plain.',
    behaviour:
      'Elephants live in herds led by the oldest female, who remembers the way to water through a drought; the trunk holds some forty thousand muscles, used to feed, drink, greet, and dig.',
    status: '⚠️ Vulnerable — elephants are hunted for ivory and squeezed by farms; protecting them protects the whole savanna, for the elephant is its great gardener.',
  },
  ostrich: {
    fieldNote:
      'The biggest bird on Earth — the ostrich strides the open savanna by day, pecking up seeds, shoots and the odd insect. Far too heavy to fly, it runs faster than a racehorse on two long legs.',
    behaviour:
      'It cannot fly, but sprints at forty miles an hour and kicks hard enough to fend off a lion; it lays the largest egg of any bird, about the size of two dozen chicken eggs.',
    status: 'Common across the plains — the ostrich is at home on the open grassland, its great speed and sharp eyes keeping it a step ahead of the hunters.',
  },
};

/**
 * The species table — DATA. The Meadow's tier-1 roster: common, slow, docile
 * animals with varied activity windows so time-of-day gating is real
 * (field mouse and rabbit are out day and night; quail forages at dawn; the hedgehog is
 * crepuscular at dusk).
 */
export const SPECIES: Record<SpeciesId, SpeciesDef> = {
  fieldmouse: {
    id: 'fieldmouse',
    gait: 'walk',
    displayName: 'Field Mouse',
    biome: 'meadow',
    spawnWeight: 6,
    baseFleeSpeed: 2.6,
    detectionRadius: 2.5,
    activityWindow: 'any',
    tier: 1,
    // EASY: slow flee (2.6) + common. High base so a starter mouse is reliable.
    // Plan #12 spread (~0.82): 0.75 -> 0.62 so skill (bait/proximity) matters more.
    baseCatchRate: 0.62,
    bait: 'seeds',
    color: 0x8a7b6b,
    size: 0.45,
    profile:
      'Field mice turn up almost anywhere and eat mostly seeds and grains. They breed several times a year, which is why they are the commonest catch in the meadow.',
  },
  rabbit: {
    id: 'rabbit',
    gait: 'hop',
    displayName: 'Rabbit',
    biome: 'meadow',
    spawnWeight: 3,
    // PR #5.1 feel: eased 4.2 -> 3.8 so a player (maxSpeed 6) closes the gap
    // without an endless chase, but it's still the brisk one of the roster.
    baseFleeSpeed: 3.8,
    detectionRadius: 3.5,
    activityWindow: 'any',
    tier: 1,
    // MEDIUM: brisk flee (3.8) — catchable bare, but the right bait clearly helps.
    // Plan #12 spread (~0.82): 0.50 -> 0.41.
    baseCatchRate: 0.41,
    bait: 'greens',
    color: 0xb8a584,
    size: 0.55,
    profile:
      'Rabbits graze on grasses and clover and bolt for cover in a zig-zag when startled. Their big ears help them hear danger coming.',
  },
  quail: {
    id: 'quail',
    gait: 'bird',
    displayName: 'Quail',
    biome: 'meadow',
    spawnWeight: 2,
    // PR #5.1 feel: eased 4.6 -> 4.0 (still the fastest/wariest tier-1, but
    // catchable on foot rather than a marathon).
    baseFleeSpeed: 4.0,
    detectionRadius: 4.0,
    activityWindow: 'dawn',
    tier: 1,
    // HARD: fastest + wariest (flee 4.0, detection 4.0). Low base so seeds (its
    // diet) are effectively REQUIRED — the moment bait stops feeling optional.
    // Plan #12 spread (~0.82): 0.32 -> 0.26.
    baseCatchRate: 0.26,
    bait: 'seeds',
    color: 0x9c7b4a,
    size: 0.5,
    profile:
      'Quail forage at first light for seeds and shoots, and would rather run than fly. Coveys roost together in a circle, tails pointing in.',
    seasonTag: 'summer-visitor', // §4.6 D1b — a summer-breeding migratory gamebird; here to breed, gone-but-not-quite by winter
  },
  hedgehog: {
    id: 'hedgehog',
    gait: 'walk',
    displayName: 'Hedgehog',
    biome: 'meadow',
    spawnWeight: 2,
    baseFleeSpeed: 1.8,
    detectionRadius: 2.0,
    activityWindow: 'dusk',
    tier: 1,
    // EASIEST: slowest + most docile (flee 1.8). The confidence-building catch.
    // Plan #12 spread (~0.82): 0.85 -> 0.70 (still the most catchable; point-blank
    // ~0.91 bare, so even the easy one isn't a guaranteed tap without help).
    baseCatchRate: 0.7,
    bait: 'insects',
    color: 0x5c4a3a,
    size: 0.5,
    profile:
      'Hedgehogs come out at dusk to hunt insects and worms. When threatened they curl into a spiky ball — they\'re calm and easy to approach.',
  },
  // --- Woodland, tier 2 — harder than every Meadow animal (lower baseCatchRate
  //     than the Meadow average, faster flee than the Meadow's fastest). ---
  redsquirrel: {
    id: 'redsquirrel',
    gait: 'hop',
    displayName: 'Red Squirrel',
    biome: 'woodland',
    spawnWeight: 4,
    // TIER 2: quick + wary, darts for the trees. flee 4.4 > Meadow's fastest (4.0).
    baseFleeSpeed: 4.4,
    detectionRadius: 4.2,
    activityWindow: 'day',
    tier: 2,
    // Plan #12 spread (~0.82): 0.42 -> 0.34.
    baseCatchRate: 0.34,
    bait: 'seeds',
    color: 0xb5632a,
    size: 0.5,
    profile:
      'Red squirrels forage by day for seeds, nuts and cones, burying caches to dig up later. They are quick and wary, and bolt up the nearest trunk when alarmed.',
  },
  robin: {
    id: 'robin',
    gait: 'bird',
    displayName: 'Robin',
    biome: 'woodland',
    spawnWeight: 3,
    // TIER 2: the hardest yet — baseCatchRate (below the Meadow min), flee 4.6
    // (above the Meadow max 4.0). A flighty dawn songbird.
    baseFleeSpeed: 4.6,
    detectionRadius: 4.5,
    activityWindow: 'dawn',
    tier: 2,
    // Plan #12 spread (~0.82): 0.30 -> 0.25 (still the hardest; > 0, catchable).
    baseCatchRate: 0.25,
    bait: 'insects',
    color: 0x9c5042,
    size: 0.42,
    profile:
      'Robins sing from first light and hunt insects, worms and grubs — often following a digging gardener for an easy meal. They are bold but flighty, quick to flit off.',
  },
  // --- Woodland, tier 2 (Plan #9) — deepen the biome ---
  badger: {
    id: 'badger',
    gait: 'walk',
    displayName: 'Badger',
    biome: 'woodland',
    spawnWeight: 3,
    // SLOW but WARY: low flee (3.6) yet a low catch rate — it's caution, not speed
    // (wide detection). The night-only animal: be out after dark to find it.
    baseFleeSpeed: 3.6,
    detectionRadius: 4.0,
    activityWindow: 'night',
    tier: 2,
    baseCatchRate: 0.32,
    bait: 'insects',
    color: 0x44444a,
    size: 0.6,
    profile:
      'Badgers live underground in setts and come out at night to snuffle for earthworms, their favorite food. Their bold black-and-white striped face is a warning to leave them be.',
  },
  roedeer: {
    id: 'roedeer',
    gait: 'walk',
    displayName: 'Roe Deer',
    biome: 'woodland',
    spawnWeight: 2,
    // FAST + skittish: flee 4.6 (tied with the robin), a low rate. A dusk browser.
    baseFleeSpeed: 4.6,
    detectionRadius: 4.4,
    activityWindow: 'dusk',
    tier: 2,
    baseCatchRate: 0.28,
    bait: 'greens',
    color: 0xa9784e,
    size: 0.7,
    profile:
      'Roe deer browse on leaves, shoots and brambles at dawn and dusk, slipping between the trees. They freeze at the faintest sound, then bound away with a sharp bark.',
  },
  // --- Wetland, tier 3 (Plan #9) — the hardest roster: rate below the Woodland band ---
  mallard: {
    id: 'mallard',
    gait: 'bird',
    displayName: 'Mallard',
    biome: 'wetland',
    spawnWeight: 4,
    baseFleeSpeed: 4.4,
    detectionRadius: 4.2,
    activityWindow: 'day',
    tier: 3,
    // The Wetland VALVE (0.50 → ~0.59 bait-less, the proven anti-lockout valve rate, like the
    // dunlin/snow-bunting/twite): a common, calm dabbling duck — catchable bait-less so the Wetland is
    // never a bait-gated wall (the frog stays the harder catch). Still below the Meadow valves (the ramp holds).
    baseCatchRate: 0.5,
    bait: 'greens',
    color: 0x2f5d3a,
    size: 0.5,
    profile:
      'Mallards dabble at the water\'s surface, tipping upside-down to reach pondweed and seeds. The male\'s glossy green head shines in the sun; both burst into noisy flight when startled.',
  },
  frog: {
    id: 'frog',
    gait: 'hop',
    displayName: 'Common Frog',
    biome: 'wetland',
    spawnWeight: 5,
    // HARDEST yet (0.20): tiny, skittish, the fastest flee (4.8) — a single leap to
    // the water. Catchable, but only with the right approach + bait.
    baseFleeSpeed: 4.8,
    detectionRadius: 4.5,
    activityWindow: 'dawn',
    tier: 3,
    baseCatchRate: 0.2,
    bait: 'insects',
    color: 0x5f8f3f,
    size: 0.32,
    profile:
      'Common frogs catch insects, slugs and worms with a flick of their sticky tongue. They breathe through damp skin and escape danger with one powerful leap back into the water.',
    // Slice W: the frog leaps to the water when startled (P5) — out of the hand net's
    // reach; the dip-net (B1) is the answer. (The mallard bursts into flight instead.)
    fleesToWater: true,
  },
  // --- Highlands (tier 4 — alpine high-tops) ------
  ptarmigan: {
    id: 'ptarmigan',
    gait: 'bird',
    displayName: 'Rock Ptarmigan',
    biome: 'highlands',
    spawnWeight: 5,
    // The Highlands VALVE (0.50 → ~0.59 bait-less, the proven anti-lockout valve rate): a calm ground
    // grouse that relies on camouflage then flushes — catchable bait-less so the Highlands access gate is
    // never a bait-gated wall (the mountain hare + dotterel stay the hard catches). Still below the Meadow valves.
    baseFleeSpeed: 4.2,
    detectionRadius: 4.0,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.5,
    bait: 'greens',
    color: 0xb8b4a4,
    size: 0.36,
    profile:
      'Rock ptarmigan live higher up the mountain than almost any other bird. They swap their speckled brown summer feathers for pure white in winter, vanishing against the snow.',
  },
  mountainhare: {
    id: 'mountainhare',
    gait: 'hop',
    displayName: 'Mountain Hare',
    biome: 'highlands',
    // The FASTEST flee in the game (5.2, still below the player's maxSpeed 6 — so
    // catchable on foot, but only just): alpine hares are explosively quick.
    spawnWeight: 4,
    baseFleeSpeed: 5.2,
    detectionRadius: 5.0,
    activityWindow: 'dusk',
    tier: 4,
    baseCatchRate: 0.15,
    bait: 'greens',
    color: 0x9aa3ad,
    size: 0.46,
    profile:
      'A native hare of the high tops, the mountain hare turns blue-gray then white in winter for camouflage. It can bound away faster than almost anything on the hill.',
  },
  dotterel: {
    id: 'dotterel',
    gait: 'bird',
    displayName: 'Dotterel',
    biome: 'highlands',
    // The HARDEST catch (0.12): a small, rare wader of the highest tops.
    spawnWeight: 3,
    baseFleeSpeed: 3.8,
    detectionRadius: 4.2,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.12,
    bait: 'insects',
    color: 0xa9763f,
    size: 0.3,
    profile:
      'Dotterel nest on the highest, stoniest ground of all. Unusually, it is the female who is brighter colored — the male sits on the eggs and raises the chicks alone.',
    seasonTag: 'summer-visitor', // §4.6 D1b — a summer visitor to the high tops (its status says so); scarce-not-gone in winter
  },
  // --- Riverbank (§4.2) — flowing water; tier 4-5, the dip-net's biome. ---
  reedbunting: {
    id: 'reedbunting',
    gait: 'bird',
    displayName: 'Reed Bunting',
    biome: 'riverbank',
    // The Riverbank VALVE (0.52): a small, calm seed-eater of the reeds — comfortably
    // catchable bait-less with the starter (the anti-lockout valve, like each biome's easiest).
    spawnWeight: 6,
    baseFleeSpeed: 2.6,
    detectionRadius: 2.4,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.52,
    bait: 'seeds',
    color: 0x7a6a4a,
    size: 0.32,
    profile:
      'Reed buntings work the reedy margins of rivers and wet farmland for seeds. The black-headed male sings a simple scratchy song from a swaying reed.',
  },
  watervole: {
    id: 'watervole',
    gait: 'walk',
    displayName: 'Water Vole',
    biome: 'riverbank',
    spawnWeight: 5,
    baseFleeSpeed: 3.4,
    detectionRadius: 2.8,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.38,
    bait: 'greens',
    color: 0x6b5a45,
    size: 0.3, // the small bankside grazer — drawn about half the otter's length
    profile:
      'The water vole grazes bankside grasses, then dives off the bank with a plop when startled. One of the fastest-declining mammals anywhere.',
    // §55 reuse: the vole leaps INTO the river when startled (like the frog) — out of the
    // hand net's reach; the dip-net (B1) is the answer again (the Riverbank synergy).
    fleesToWater: true,
  },
  greywagtail: {
    id: 'greywagtail',
    gait: 'bird',
    displayName: 'Grey Wagtail',
    biome: 'riverbank',
    spawnWeight: 4,
    baseFleeSpeed: 4.2,
    detectionRadius: 3.6,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.28,
    bait: 'insects',
    color: 0xc9bf55,
    size: 0.28,
    profile:
      'A wagtail of fast, stony rivers, snapping up insects at the water’s edge — bobbing its long tail and flashing vivid lemon-yellow underneath, despite the “grey” name.',
  },
  dipper: {
    id: 'dipper',
    gait: 'bird',
    displayName: 'Dipper',
    biome: 'riverbank',
    // The Riverbank's HARDEST (0.20): a rare, fast river specialist.
    spawnWeight: 3,
    baseFleeSpeed: 4.4,
    detectionRadius: 3.8,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.2,
    bait: 'insects',
    color: 0x4a3f38,
    size: 0.3,
    profile:
      'The only songbird that swims: the dipper walks underwater along the riverbed hunting larvae, then bobs on a midstream rock, white bib flashing. A sign of clean, fast water.',
  },
  // --- Riverbank fish-eaters (§4.1.5) — the FISH diet. Catchable BAIT-LESS (hard); fish bait
  //     (research-gated) makes them easier, never required (anti-lockout). ---
  kingfisher: {
    id: 'kingfisher',
    gait: 'bird',
    displayName: 'Kingfisher',
    biome: 'riverbank',
    spawnWeight: 3,
    baseFleeSpeed: 4.6,
    detectionRadius: 4.0,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.2,
    bait: 'fish', // §4.1.5 — eats fish (dives for small fish)
    color: 0x1a8fb5, // electric blue
    size: 0.28,
    profile:
      'An electric-blue arrow over the river: the kingfisher sits still on a low branch, then plunges head-first to spear a small fish, and is back in a flash. Flies off fast when disturbed.',
    // No fleesToWater: it dives FOR fish but escapes by FLIGHT, not by hiding in the water.
  },
  otter: {
    id: 'otter',
    gait: 'walk',
    displayName: 'Otter',
    biome: 'riverbank',
    // The APEX catch (0.15, the hardest in the game): a large, elusive, crepuscular river hunter.
    spawnWeight: 2,
    baseFleeSpeed: 4.6,
    detectionRadius: 4.2,
    activityWindow: 'dusk',
    tier: 5,
    baseCatchRate: 0.15,
    bait: 'fish', // §4.1.5 — a fish hunter of the whole river
    color: 0x5a4632,
    size: 0.56, // the large river hunter — the biggest animal on the riverbank
    profile:
      'A sleek river hunter: the otter works the water at dusk for fish, hunting underwater with whiskers that feel the current. At the first alarm it slips into the river and is gone.',
    // §55 reuse: the otter slips INTO the river to escape — the dip-net's biome deepens (the
    // third fleesToWater species, the apex of the water-edge catch).
    fleesToWater: true,
  },
  // --- Coast (§4.2) — the sea; tier 4-5, the fish-diet synergy + the apex grey seal. ---
  linnet: {
    id: 'linnet',
    gait: 'bird',
    displayName: 'Linnet',
    biome: 'coast',
    // The Coast VALVE (0.50): a small, calm seed-eater of the dunes — catchable bait-less.
    spawnWeight: 6,
    baseFleeSpeed: 2.8,
    detectionRadius: 2.6,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.5,
    bait: 'seeds',
    color: 0x9a5a4a,
    size: 0.22,
    profile:
      'A small finch of coastal scrub and dunes, eating seeds from low plants. The breeding male flushes rose-pink — but it is in serious decline, hit hard by the loss of seeding ground.',
  },
  brentgoose: {
    id: 'brentgoose',
    gait: 'bird',
    displayName: 'Brent Goose',
    biome: 'coast',
    spawnWeight: 4,
    baseFleeSpeed: 3.6,
    detectionRadius: 3.4,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.38,
    bait: 'greens',
    color: 0x33312e,
    size: 0.5,
    profile:
      'A small, dark winter goose that grazes the eelgrass and saltmarsh of the shallow coast, traveling in loose chattering flocks low over the water.',
    seasonTag: 'winter-visitor', // §4.6 D1b — a winter visitor in good numbers (its status says so); scarce-not-gone in summer
  },
  turnstone: {
    id: 'turnstone',
    gait: 'bird',
    displayName: 'Turnstone',
    biome: 'coast',
    spawnWeight: 5,
    baseFleeSpeed: 4.0,
    detectionRadius: 3.4,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.34,
    bait: 'insects',
    color: 0xb5733f,
    size: 0.28,
    profile:
      'A stout tideline shorebird that flips over seaweed and stones with its short strong bill to grab the sandhoppers and small invertebrates hiding beneath.',
  },
  herringgull: {
    id: 'herringgull',
    gait: 'bird',
    displayName: 'Herring Gull',
    biome: 'coast',
    spawnWeight: 4,
    baseFleeSpeed: 3.8,
    detectionRadius: 3.6,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.32,
    bait: 'fish', // §4.1.5 — fish + scavenge
    color: 0xe6e8ec,
    size: 0.5,
    profile:
      'A big, bold gull that takes fish and scavenges the shore — and, surprisingly, a bird in serious decline: the town gull masks a real fall in wild seabird colonies.',
  },
  greyseal: {
    id: 'greyseal',
    gait: 'walk',
    displayName: 'Grey Seal',
    biome: 'coast',
    // The new APEX catch (0.12, the hardest of all): a large, wary, offshore hunter.
    spawnWeight: 2,
    baseFleeSpeed: 4.8,
    detectionRadius: 4.5,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.12,
    bait: 'fish', // §4.1.5 — a fish hunter of the open sea
    color: 0xb0a89a,
    size: 0.56,
    profile:
      'A powerful sea hunter that hauls out on the rocks and hunts fish offshore on a single long breath. A conservation success — strong protection has brought the grey seal back from the brink.',
    // §55 reuse: the seal slides INTO the sea to escape — the apex water-diver; the dip-net's
    // biggest moment (across the open sea).
    fleesToWater: true,
  },
  // --- Moor (§4.2) — the 1st BRANCHED biome; honest declining uplanders, no new mechanic. ---
  // Dry heather upland → NO water (no fleesToWater), cover-sparse → the net shines. Catch-band
  // mirrors the Coast (0.14–0.5). CJ2 gaits by tag: four BIRDs + the red deer's WALK.
  twite: {
    id: 'twite',
    gait: 'bird',
    displayName: 'Twite',
    biome: 'moor',
    // The Moor VALVE (0.50): a small, calm seed-eater — catchable bait-less (anti-lockout).
    spawnWeight: 6,
    baseFleeSpeed: 2.8,
    detectionRadius: 2.6,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.5,
    bait: 'seeds',
    color: 0x7a5a3a,
    size: 0.28,
    profile:
      'The moorland linnet — a small upland finch with a pink rump, picking seeds from low moorland plants in restless flocks. In serious decline, hit by the loss of its seeding ground.',
  },
  stonechat: {
    id: 'stonechat',
    gait: 'bird',
    displayName: 'Stonechat',
    biome: 'moor',
    spawnWeight: 5,
    baseFleeSpeed: 3.4,
    detectionRadius: 3.0,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.4,
    bait: 'insects',
    color: 0xc2542a,
    size: 0.26,
    profile:
      'The gorse-top sentinel, hawking insects from a low perch and scolding “tac-tac” like two stones. The black-headed, orange-breasted male is a genuine recovery story.',
  },
  redgrouse: {
    id: 'redgrouse',
    gait: 'bird',
    displayName: 'Red Grouse',
    biome: 'moor',
    spawnWeight: 4,
    baseFleeSpeed: 3.6,
    detectionRadius: 3.4,
    activityWindow: 'day',
    tier: 4,
    baseCatchRate: 0.36,
    bait: 'greens',
    color: 0x8a3a2a,
    size: 0.4,
    profile:
      'The bird of the heather, cropping young shoots and bursting up underfoot with a loud “go-back, go-back”. The reddish moorland form of the willow ptarmigan, a grouse of the heather uplands.',
  },
  curlew: {
    id: 'curlew',
    gait: 'bird',
    displayName: 'Curlew',
    biome: 'moor',
    spawnWeight: 4,
    baseFleeSpeed: 3.9,
    detectionRadius: 3.8,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.28,
    bait: 'insects',
    color: 0xa88a5a,
    size: 0.42,
    profile:
      'The voice of the moor — one of the largest shorebirds, probing the soft ground with a huge sickle bill and rising with a haunting bubbling cry. Near-threatened, and these uplands are its global stronghold.',
  },
  reddeer: {
    id: 'reddeer',
    gait: 'walk',
    displayName: 'Red Deer',
    biome: 'moor',
    // The Moor APEX (0.14): large, wary, fast — one of the largest wild land mammals.
    spawnWeight: 2,
    baseFleeSpeed: 4.6,
    detectionRadius: 4.5,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.14,
    bait: 'greens',
    color: 0x8a5a3a,
    size: 0.62,
    profile:
      'The monarch of the moor, grazing the open hill in wary herds and flowing away at the faintest scent. The autumn stag roars across the glen under great branching antlers.',
  },
  // --- Pine Forest (§4.2) — the 1st CLOSED/dense biome; old boreal pinewood, the conservation stakes. ---
  // A dry forest → NO water. The dense PINES are VISUAL atmosphere (not cover, not collision); cover is
  // the usual low spots. CJ2 gaits by tag: four BIRDs + the marten's WALK. Catch-band 0.18–0.55.
  crossbill: {
    id: 'crossbill',
    gait: 'bird',
    displayName: 'Red Crossbill',
    biome: 'pineforest',
    // The Pine VALVE (0.55): a calm seed-eater of the cones — catchable bait-less (anti-lockout).
    spawnWeight: 6,
    baseFleeSpeed: 2.8,
    detectionRadius: 2.6,
    activityWindow: 'day',
    tier: 2,
    baseCatchRate: 0.55,
    bait: 'seeds',
    color: 0xb5432e, // the brick-red male
    size: 0.3,
    profile:
      'A chunky finch that levers conifer seeds from cones with its uniquely crossed bill. The red crossbill roams the conifer forests of the world, drifting wherever the cones ripen.',
  },
  coaltit: {
    id: 'coaltit',
    gait: 'bird',
    displayName: 'Coal Tit',
    biome: 'pineforest',
    spawnWeight: 6,
    baseFleeSpeed: 3.2,
    detectionRadius: 2.8,
    activityWindow: 'day',
    tier: 2,
    baseCatchRate: 0.5,
    bait: 'seeds',
    color: 0x5a5048, // dark cap, buff body
    size: 0.24,
    profile:
      'The smallest of the tits — a restless conifer specialist with a black cap and a white nape-patch, hoarding seeds in the bark. Common and at home across the pinewoods.',
  },
  crestedtit: {
    id: 'crestedtit',
    gait: 'bird',
    displayName: 'Crested Tit',
    biome: 'pineforest',
    spawnWeight: 5,
    baseFleeSpeed: 3.4,
    detectionRadius: 3.0,
    activityWindow: 'day',
    tier: 2,
    baseCatchRate: 0.42,
    bait: 'insects',
    color: 0x8a7a5a,
    size: 0.25,
    profile:
      'A pinewood specialist with a small speckled crest, gleaning insects from the old pines and nesting in rotten stumps. It clings to mature conifer forest, scarce wherever the old stands are lost.',
  },
  capercaillie: {
    id: 'capercaillie',
    gait: 'bird',
    displayName: 'Capercaillie',
    biome: 'pineforest',
    // The hero — hard (0.24): a huge wary grouse, the soul of the pinewood.
    spawnWeight: 3,
    baseFleeSpeed: 3.8,
    detectionRadius: 3.8,
    activityWindow: 'day',
    tier: 3,
    baseCatchRate: 0.24,
    bait: 'greens',
    color: 0x2c2c33, // the great black male
    size: 0.52,
    profile:
      'A turkey-sized grouse that crops pine shoots and blaeberry on the forest floor. ⚠️ On the brink across much of its range — local populations have crashed, lost from whole forests.',
  },
  pinemarten: {
    id: 'pinemarten',
    gait: 'walk',
    displayName: 'Pine Marten',
    biome: 'pineforest',
    // The Pine APEX (0.18): a wary, agile climber — berries lure it down to the floor.
    spawnWeight: 2,
    baseFleeSpeed: 4.6,
    detectionRadius: 4.4,
    activityWindow: 'day',
    tier: 3,
    baseCatchRate: 0.18,
    bait: 'greens', // berries are a real staple of its diet
    color: 0x6a4427, // chestnut-brown, cream bib
    size: 0.46,
    profile:
      'A lithe, cat-sized climber of the pines, chestnut-brown with a cream throat-bib — berries are a real staple of its varied diet. A genuine recovery, spreading back at last.',
  },
  // --- Cave (§4.2) — the always-dark biome; 4 bats (insects) + the underground eel (fish). ---
  // ⚠️ THE TWIST IS DATA: every cave species is activityWindow:'any' (active at EVERY phase — the
  // existing mouse/rabbit flag; cave-dwellers ignore the surface cycle). The cave does NOT touch the
  // clock — a cave catch carries the REAL surface phase (no trivialization). Gaits: bats = bird, eel = walk.
  pipistrelle: {
    id: 'pipistrelle',
    gait: 'bird',
    displayName: 'Common Pipistrelle',
    biome: 'cave',
    // The Cave VALVE (0.5): a tiny, common bat — catchable bait-less (anti-lockout).
    spawnWeight: 6,
    baseFleeSpeed: 3.2,
    detectionRadius: 2.8,
    activityWindow: 'any', // ⚠️ the twist — always active in the endless dark
    tier: 5,
    baseCatchRate: 0.5,
    bait: 'insects',
    color: 0x4a3a2e,
    size: 0.22,
    profile:
      'The smallest and commonest bat — it flits after midges on fast jerky wingbeats, catching hundreds an hour by echolocation. In the cave’s dark it keeps no surface hours.',
  },
  daubentonbat: {
    id: 'daubentonbat',
    gait: 'bird',
    displayName: 'Daubenton’s Bat',
    biome: 'cave',
    spawnWeight: 5,
    baseFleeSpeed: 3.4,
    detectionRadius: 3.0,
    activityWindow: 'any',
    tier: 5,
    baseCatchRate: 0.42,
    bait: 'insects',
    color: 0x6a5a48,
    size: 0.24,
    profile:
      'The “water bat” — it skims low over the underground pool like a tiny hovercraft, gaffing insects off the surface with its feet and tail. Abroad at any hour in the dark.',
  },
  longearedbat: {
    id: 'longearedbat',
    gait: 'bird',
    displayName: 'Brown Long-eared Bat',
    biome: 'cave',
    spawnWeight: 4,
    baseFleeSpeed: 3.2,
    detectionRadius: 3.2,
    activityWindow: 'any',
    tier: 5,
    baseCatchRate: 0.36,
    bait: 'insects',
    color: 0x7a6a55,
    size: 0.26,
    profile:
      'The “whispering bat” — its ears are nearly as long as its body, drinking the faintest rustle as it gleans moths straight off the cave walls. Sensitive to any disturbance.',
  },
  horseshoebat: {
    id: 'horseshoebat',
    gait: 'bird',
    displayName: 'Greater Horseshoe Bat',
    biome: 'cave',
    // A HERO — hard (0.24): rare, strictly protected.
    spawnWeight: 3,
    baseFleeSpeed: 3.6,
    detectionRadius: 3.6,
    activityWindow: 'any',
    tier: 5,
    baseCatchRate: 0.24,
    bait: 'insects',
    color: 0x8a7560,
    size: 0.3,
    profile:
      'A big bat that hangs wrapped in its wings in the deep cave, echolocating through a strange horseshoe-shaped nose. ⚠️ Rare and strictly protected — a few caves hold almost all of them.',
  },
  eel: {
    id: 'eel',
    gait: 'walk',
    displayName: 'European Eel',
    biome: 'cave',
    // The Cave APEX (0.16): a serpentine hunter of the dark pool — the 2nd hero.
    spawnWeight: 2,
    baseFleeSpeed: 3.8,
    detectionRadius: 3.8,
    activityWindow: 'any',
    tier: 5,
    baseCatchRate: 0.16,
    bait: 'fish',
    color: 0x2e3a30,
    size: 0.42,
    profile:
      'A serpentine shadow of the dark pool, born in the far Sargasso Sea and drifting thousands of miles to get here. ⚠️ Critically endangered — crashed by over 90%, and almost impossible to study.',
    // §55 reuse: the eel slips INTO the underground pool to escape — the dip-net's cave moment.
    fleesToWater: true,
  },
  // --- Tidal/Saltmarsh (§4.2) — the 5th SHELLFISH diet; honest estuary waders. All gait BIRD. ---
  // ⚠️ Shellfish ONLY on the true mollusc-eaters (oystercatcher, knot); the worm/invert-eaters stay
  // 'insects'. ZERO existing species re-pinned. The waders fly to flee (no fleesToWater). Tier 6.
  dunlin: {
    id: 'dunlin',
    gait: 'bird',
    displayName: 'Dunlin',
    biome: 'tidal',
    // The Tidal VALVE (0.5): a small, common wader — catchable bait-less (anti-lockout).
    spawnWeight: 6,
    baseFleeSpeed: 3.0,
    detectionRadius: 2.8,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.5,
    bait: 'insects',
    color: 0x8a7a68,
    size: 0.24,
    profile:
      'The commonest small shorebird of the mud, probing the wet flats for worms and insects in restless flocks. Common in winter, but declining where its wet nesting grounds are drained.',
  },
  oystercatcher: {
    id: 'oystercatcher',
    gait: 'bird',
    displayName: 'Oystercatcher',
    biome: 'tidal',
    spawnWeight: 5,
    baseFleeSpeed: 3.4,
    detectionRadius: 3.2,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.4,
    bait: 'shellfish', // §4.2 — its real diet, home at last: cockles + mussels
    color: 0x2a2a2e, // pied black-and-white (the orange bill is the model accent)
    size: 0.36,
    profile:
      'The pied “sea-pie”, hammering open cockles and mussels with its stout orange bill — the bird of the cockle beds, home at last. A species of conservation concern, in recent decline.',
  },
  redshank: {
    id: 'redshank',
    gait: 'bird',
    displayName: 'Redshank',
    biome: 'tidal',
    spawnWeight: 5,
    baseFleeSpeed: 3.6,
    detectionRadius: 3.6, // "the sentinel of the marsh" — quick to alarm
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.36,
    bait: 'insects', // worms + small inverts of the marsh creeks (NOT shellfish — honest)
    color: 0x7a6a52,
    size: 0.3,
    profile:
      'The sentinel of the marsh, picking worms from the saltmarsh creeks on bright orange-red legs — the first to cry the alarm. Declining fast as saltmarsh is squeezed.',
  },
  avocet: {
    id: 'avocet',
    gait: 'bird',
    displayName: 'Pied Avocet',
    biome: 'tidal',
    spawnWeight: 4,
    baseFleeSpeed: 3.8,
    detectionRadius: 3.8,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.28,
    bait: 'insects', // sweeps tiny shrimps + inverts (NOT shellfish — honest)
    color: 0xe6e8ec,
    size: 0.36,
    profile:
      'The elegant up-curved bill, sweeping the shallows for tiny shrimps and insects on long blue-gray legs. A conservation success — back from local extinction, a symbol of wildlife conservation.',
  },
  knot: {
    id: 'knot',
    gait: 'bird',
    displayName: 'Knot',
    biome: 'tidal',
    // The Tidal APEX (0.2): a wary mudflat shellfish-feeder of the great flocks.
    spawnWeight: 3,
    baseFleeSpeed: 3.9,
    detectionRadius: 4.0,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.2,
    bait: 'shellfish', // §4.2 — tiny shellfish + molluscs of the mudflats
    color: 0x9a958a,
    size: 0.3,
    profile:
      'The smoke over the mudflats — a gray shorebird in flocks tens of thousands strong, probing for tiny shellfish. ⚠️ Near-threatened; it depends on a handful of estuaries, so losing one hits all.',
    seasonTag: 'winter-visitor', // §4.6 D1b — flies from the high Arctic to winter here (its profile says so); scarce-not-gone in summer
  },
  // --- Alpine/Montane (§4.2) — the difficulty CEILING. Pure DATA: difficulty = tuning EXISTING knobs
  // (baseCatchRate / detectionRadius / baseFleeSpeed) + the biome's LOW cover (1 boulder). All gait BIRD.
  // ⚠️ The crux: a TAME snow-bunting VALVE (lowest detectionRadius → never spooks exposed → calm → no
  // flee penalty; high baseCatchRate → bait-less point-blank) keeps the FLOOR fair DESPITE zero cover.
  // The wary apex (ring ouzel — highest detectionRadius, lowest baseCatchRate, still > 0) is the CEILING:
  // hard, never a wall. NO raptor (eagle/raven = carrion/predator, no honest bait — dropped). Tier 5. ---
  snowbunting: {
    id: 'snowbunting',
    gait: 'bird',
    displayName: 'Snow Bunting',
    biome: 'alpine',
    // ⚠️ THE TAME VALVE (the anti-lockout floor): the LOWEST detectionRadius in the game (~2.0 — it does
    // NOT spook even approached EXPOSED → stays calm → no flee penalty) + a HIGH baseCatchRate (0.5) →
    // catchable BAIT-LESS, point-blank, with ZERO cover. Wariness, not cover, is the dial (pinned).
    spawnWeight: 6,
    baseFleeSpeed: 2.6, // it barely lifts — the confiding "snowflake"
    detectionRadius: 2.0, // the lowest in the game — tame on the tops
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.5,
    bait: 'seeds',
    color: 0xe8e8ec, // snow-white plumage (the dark wing-tips are the model accent)
    size: 0.22,
    profile:
      'The snowflake of the summit, so confiding it feeds at a walker’s feet — the highest-nesting bird of these mountains. ⚠️ A tiny vulnerable population with nowhere higher to go as the snowline retreats.',
  },
  meadowpipit: {
    id: 'meadowpipit',
    gait: 'bird',
    displayName: 'Meadow Pipit',
    biome: 'alpine',
    spawnWeight: 6,
    baseFleeSpeed: 3.2,
    detectionRadius: 2.8,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.4,
    bait: 'insects',
    color: 0x9a8a6a, // streaky olive-brown
    size: 0.2,
    profile:
      'The small streaked bird of the open hill, flitting low over the grass and rock for insects — the steady background life of every summit. Common, but slowly declining on the lower moors.',
  },
  wheatear: {
    id: 'wheatear',
    gait: 'bird',
    displayName: 'Northern Wheatear',
    biome: 'alpine',
    spawnWeight: 5,
    baseFleeSpeed: 3.6,
    detectionRadius: 3.5,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.3,
    bait: 'insects',
    color: 0xa8a09a, // grey-and-buff (the white rump is the model accent)
    size: 0.22,
    profile:
      'The bobbing white-rump of the stony tops, bounding between boulders after insects — a long-haul migrant up from Africa for the brief hill summer. Widespread but declining at both ends of its journey.',
    seasonTag: 'summer-visitor', // §4.6 D1b — a long-haul summer migrant up from Africa (its profile says so); scarce-not-gone in winter
  },
  goldenplover: {
    id: 'goldenplover',
    gait: 'bird',
    displayName: 'Golden Plover',
    biome: 'alpine',
    // Hard (0.18): wary, far-carrying, slips away long before you near.
    spawnWeight: 4,
    baseFleeSpeed: 4.0,
    detectionRadius: 4.5,
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.18,
    bait: 'insects',
    color: 0x8a7a3a, // spangled gold-and-black
    size: 0.3,
    profile:
      'The haunting whistle of the high plateau, spangled gold and black, standing sentinel on a hummock and slipping away before you near. ⚠️ Declining — pushed off the warming southern tops, squeezed upslope.',
  },
  ringouzel: {
    id: 'ringouzel',
    gait: 'bird',
    displayName: 'Ring Ouzel',
    biome: 'alpine',
    // ⚠️ THE APEX / CEILING (0.10 — BELOW the highlands dotterel's 0.12, the genuine ceiling) + the
    // HIGHEST detectionRadius in the game (5.5 — the wariest catch): it spooks at long range, and the
    // biome's LOW cover means you trip the flee with nowhere to hide → it demands the throwing-net + the
    // one boulder + patience. ⚠️ baseCatchRate > 0 — catchable WITH MASTERY (net + calm), never a wall.
    spawnWeight: 3,
    baseFleeSpeed: 4.4, // fast, but below maxSpeed (6) — catchable on foot with the net
    detectionRadius: 5.5, // the wariest in the game (past the mountain hare's 5.0)
    activityWindow: 'day',
    tier: 5,
    baseCatchRate: 0.1,
    bait: 'insects',
    color: 0x2e2e32, // sooty blackbird-dark (the white gorget crescent is the model accent)
    size: 0.3,
    profile:
      'The shy “mountain blackbird” of the crags, a white crescent on its breast, flushing far ahead with a hard “tac-tac” — the wariest bird of the tops. ⚠️ Declining sharply, a climate-and-disturbance casualty.',
  },
  // §hedgerow — the HEDGEROW edge specialists (tier 1-2; an early biome off the Meadow). The bank vole is
  // the ANTI-LOCKOUT valve (slow, common, high base rate — catchable bait-less).
  bankvole: {
    id: 'bankvole',
    gait: 'walk',
    displayName: 'Bank Vole',
    biome: 'hedgerow',
    spawnWeight: 6,
    baseFleeSpeed: 2.6, // slow — the easy hedgerow catch (the anti-lockout floor)
    detectionRadius: 2.4,
    activityWindow: 'any',
    tier: 1,
    baseCatchRate: 0.6, // EASY — catchable bare; the corridor's reliable starter
    bait: 'seeds',
    color: 0x8a5a3c, // chestnut-red back
    size: 0.4,
    profile:
      'The chestnut-red vole of the hedge bottom — bank voles run the dense cover of bramble and bank, eating seeds, berries and nuts. They rarely venture into the open field.',
  },
  harvestmouse: {
    id: 'harvestmouse',
    gait: 'walk',
    displayName: 'Harvest Mouse',
    biome: 'hedgerow',
    spawnWeight: 4,
    baseFleeSpeed: 2.8,
    detectionRadius: 2.6,
    activityWindow: 'any',
    tier: 2,
    baseCatchRate: 0.46,
    bait: 'seeds',
    color: 0xc69a5a, // golden-russet
    size: 0.32, // one of the world's smallest rodents
    profile:
      'One of the world’s tiniest rodents, weighing less than a small coin — the harvest mouse climbs the tall grass and hedge stems by day, weaving a woven nest among them and gleaning seeds.',
  },
  yellowhammer: {
    id: 'yellowhammer',
    gait: 'bird',
    displayName: 'Yellowhammer',
    biome: 'hedgerow',
    spawnWeight: 3,
    baseFleeSpeed: 3.4,
    detectionRadius: 3.2,
    activityWindow: 'day',
    tier: 2,
    baseCatchRate: 0.4,
    bait: 'seeds',
    color: 0xe8c84a, // bright lemon-yellow head
    size: 0.42,
    profile:
      'The bright yellow bunting of the hedge-top, singing its “a-little-bit-of-bread-and-no-cheese” all summer. ⚠️ It has declined steeply as hedges and winter stubble have been lost.',
  },
  whitethroat: {
    id: 'whitethroat',
    gait: 'bird',
    displayName: 'Whitethroat',
    biome: 'hedgerow',
    spawnWeight: 3,
    baseFleeSpeed: 3.6,
    detectionRadius: 3.4,
    activityWindow: 'day',
    tier: 2,
    baseCatchRate: 0.36,
    bait: 'insects',
    color: 0xa6936f, // sandy-brown with a white throat
    size: 0.4,
    profile:
      'A restless scrub warbler that scratches out a song from the bramble-top then dives back into the hedge, taking insects in summer and berries in autumn — a long-distance migrant from the Sahel.',
  },
  // §hedgerow — the HAZEL COPSE (the remnant the corridor reaches). The dormouse is the LOAD-BEARING
  // corridor species: it can't cross open ground, so it lives here ONLY because the hedge connects in.
  dormouse: {
    id: 'dormouse',
    gait: 'walk',
    displayName: 'Hazel Dormouse',
    biome: 'copse',
    spawnWeight: 3,
    baseFleeSpeed: 2.7, // slow, but it's nocturnal + rare — found, not chased
    detectionRadius: 2.8,
    activityWindow: 'night', // strictly nocturnal — the honest dormouse
    tier: 2,
    baseCatchRate: 0.42, // the prize, but never a wall (catchable bare with patience)
    bait: 'seeds', // hazelnuts (+ berries) — maps to seeds
    color: 0xd8a657, // golden-orange fur
    size: 0.36,
    profile:
      'The golden, furry-tailed sleeper of the hazel coppice — it gnaws a neat round hole in hazelnuts and won’t cross open ground, traveling only along connected hedges. ⚠️ A vulnerable, declining species — a conservation priority.',
  },
  blackcap: {
    id: 'blackcap',
    gait: 'bird',
    displayName: 'Blackcap',
    biome: 'copse',
    spawnWeight: 3,
    baseFleeSpeed: 3.5,
    detectionRadius: 3.2,
    activityWindow: 'day',
    tier: 2,
    baseCatchRate: 0.4,
    bait: 'insects',
    color: 0x4a4a52, // grey with a black cap (the male)
    size: 0.42,
    profile:
      'The rich, fluty warbler of the coppice and scrub — “the northern nightingale”. It takes insects in summer and berries in autumn, and increasingly winters in gardens.',
  },
  // §migration — the ESTUARY migration hub (tier 7). ⚠️ DRAMATIC winter visitors (seasonTag) — their
  // composition swing (D1b) RIDES the headcount swing (BIOME_SEASONAL_POP) so winter reads as a throng of
  // Arctic migrants, summer as a near-bare flat. All gait BIRD, wary, fly to flee (no fleesToWater). The
  // proven 5 diets only (shellfish/insects/greens/seeds — the Tidal #71 pattern). No new bait.
  bartailedgodwit: {
    id: 'bartailedgodwit',
    gait: 'bird',
    displayName: 'Bar-tailed Godwit',
    biome: 'estuary',
    spawnWeight: 5,
    baseFleeSpeed: 3.7,
    detectionRadius: 3.6,
    activityWindow: 'day',
    tier: 6, // §migration — the difficulty CLASS (waders, like the Tidal); the biome's ACCESS depth is tier 7
    baseCatchRate: 0.34,
    bait: 'shellfish', // probes deep for lugworms + shellfish
    color: 0xa6815a, // warm russet-brown winter wader
    size: 0.34,
    profile:
      'A tall shorebird with a long, slightly up-tilted bill, probing the open mud for worms and shellfish — the headline Arctic migrant of the flats. ⚠️ Near-threatened; it depends on undisturbed estuary mud.',
    seasonTag: 'winter-visitor', // §migration — flies from the Arctic tundra to winter here; scarce-not-gone in summer
  },
  greyplover: {
    id: 'greyplover',
    gait: 'bird',
    displayName: 'Grey Plover',
    biome: 'estuary',
    spawnWeight: 4,
    baseFleeSpeed: 3.8,
    detectionRadius: 3.8,
    activityWindow: 'day',
    tier: 6, // §migration — the difficulty CLASS (waders, like the Tidal); the biome's ACCESS depth is tier 7
    baseCatchRate: 0.32,
    bait: 'insects', // worms + small inverts, hunted by sight
    color: 0x9a9a96, // silver-grey
    size: 0.3,
    profile:
      'A stocky silver-gray plover that runs, stops and tilts to seize a worm on the open mud — a high-Arctic breeder here only in the cold months. A species of conservation concern, tied to the health of the flats.',
    seasonTag: 'winter-visitor', // §migration — a high-Arctic breeder wintering on the estuary; scarce-not-gone in summer
  },
  wigeon: {
    id: 'wigeon',
    gait: 'bird',
    displayName: 'Wigeon',
    biome: 'estuary',
    spawnWeight: 5,
    baseFleeSpeed: 3.4,
    detectionRadius: 3.4,
    activityWindow: 'day',
    tier: 6, // §migration — the difficulty CLASS (waders, like the Tidal); the biome's ACCESS depth is tier 7
    baseCatchRate: 0.42, // a grazing duck in close rafts — less wary than the waders
    bait: 'greens', // crops eel-grass + saltmarsh greens
    color: 0x9c5a3c, // chestnut head, cream crown
    size: 0.4,
    profile:
      'A grazing duck that crops eel-grass and saltmarsh greens in whistling rafts — a winter visitor in internationally important numbers. These estuaries are a global stronghold.',
    seasonTag: 'winter-visitor', // §migration — a winter wildfowl visitor in great numbers; scarce-not-gone in summer
  },
  pintail: {
    id: 'pintail',
    gait: 'bird',
    displayName: 'Pintail',
    biome: 'estuary',
    spawnWeight: 3,
    baseFleeSpeed: 3.9,
    detectionRadius: 4.0, // the shyest of the estuary wildfowl
    activityWindow: 'day',
    tier: 6, // §migration — the difficulty CLASS (waders, like the Tidal); the biome's ACCESS depth is tier 7
    baseCatchRate: 0.28,
    bait: 'seeds', // up-ends for seeds + small life in the creeks
    color: 0x6a5a4a, // chocolate head, long needle tail
    size: 0.42,
    profile:
      'An elegant long-necked dabbling duck that up-ends in the shallow creeks for seeds — the drake’s needle tail marks it out. ⚠️ A scarce winter visitor of conservation concern, gathering at just a few estuaries.',
    seasonTag: 'winter-visitor', // §migration — a scarce winter visitor to the key estuaries; scarce-not-gone in summer
  },
  sanderling: {
    id: 'sanderling',
    gait: 'bird',
    displayName: 'Sanderling',
    biome: 'estuary',
    spawnWeight: 4,
    baseFleeSpeed: 3.6,
    detectionRadius: 3.2,
    activityWindow: 'day',
    tier: 6, // §migration — the difficulty CLASS (waders, like the Tidal); the biome's ACCESS depth is tier 7
    baseCatchRate: 0.4,
    bait: 'insects', // tiny prey snatched from the wet sand
    color: 0xdcdcd6, // very pale, almost white
    size: 0.24,
    profile:
      'A small, pale shorebird that chases the wave-edge on twinkling black legs — a long-distance migrant from the high Arctic. A species of conservation concern; it needs undisturbed shores, squeezed by people and the rising sea.',
    seasonTag: 'winter-visitor', // §migration — a high-Arctic migrant wintering on open shores; scarce-not-gone in summer
  },
  // §migration — the RESIDENTS (NO seasonTag → flat 1.0): the load-bearing stragglers who hold the bare
  // summer mudflat (the 2-slot summer surfaces mostly THESE). ⚠️ The shelduck is the ANTI-LOCKOUT valve —
  // the highest base rate of the estuary roster, catchable bait-less (a reliable bare catch in any season).
  shelduck: {
    id: 'shelduck',
    gait: 'bird',
    displayName: 'Shelduck',
    biome: 'estuary',
    spawnWeight: 5,
    baseFleeSpeed: 3.0, // big + relatively approachable — the easy estuary catch
    detectionRadius: 2.8,
    activityWindow: 'day',
    tier: 6, // §migration — the difficulty CLASS (waders, like the Tidal); the biome's ACCESS depth is tier 7
    baseCatchRate: 0.5, // EASY — the resident valve; catchable bare, present year-round (anti-lockout)
    bait: 'shellfish', // scythes the mud for tiny snails + shellfish
    color: 0xe8e8ec, // boldly pied white (the chestnut band + green head are accents)
    size: 0.44,
    profile:
      'A big, boldly pied estuary duck that scythes the wet mud for snails and shellfish — a year-round resident, present even when the migrants have gone. It holds the summer mudflat.',
  },
  ringedplover: {
    id: 'ringedplover',
    gait: 'bird',
    displayName: 'Ringed Plover',
    biome: 'estuary',
    spawnWeight: 4,
    baseFleeSpeed: 3.5,
    detectionRadius: 3.2,
    activityWindow: 'day',
    tier: 6, // §migration — the difficulty CLASS (waders, like the Tidal); the biome's ACCESS depth is tier 7
    baseCatchRate: 0.44,
    bait: 'insects', // small inverts of the shingle + mud-edge
    color: 0xb09a7a, // sandy-brown with a black collar
    size: 0.26,
    profile:
      'A small, neat plover with a black collar, running and pausing on the shingle and mud-edge — a resident of the shore, here all year. ⚠️ In serious decline: disturbance of its open nesting shores has pushed it down.',
  },
  // §desert — the SONORAN roster. All biome:'desert', the proven diets (seeds/greens/insects — NO new bait),
  // tier 6 (a parallel arm off the Coast). The activityWindow is the proven COMPOSITION lever (which cast is
  // out when); BIOME_TIME_POP is the HEADCOUNT lever (how full). Every phase has ≥1 eligible species (D1b
  // no-exclusion): dawn=jackrabbit, day=wren+roadrunner+tortoise, dusk=cottontail, night=kangaroorat+kitfox.
  cactuswren: {
    id: 'cactuswren',
    gait: 'bird',
    displayName: 'Cactus Wren',
    biome: 'desert',
    // The Desert VALVE (0.5): a calm, common day bird — catchable bait-less, it holds the floored midday (anti-lockout).
    spawnWeight: 6,
    baseFleeSpeed: 2.8,
    detectionRadius: 2.6,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.5,
    bait: 'insects',
    color: 0x9a6a44, // rufous-brown, streaked
    size: 0.24,
    profile:
      'The largest wren in North America, it nests right in the spiny arms of the cholla — the spines guard the chicks. It barely drinks, taking the water it needs from insects and cactus fruit.',
  },
  roadrunner: {
    id: 'roadrunner',
    gait: 'bird',
    displayName: 'Greater Roadrunner',
    biome: 'desert',
    spawnWeight: 4,
    baseFleeSpeed: 4.4,
    detectionRadius: 3.8,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.32,
    bait: 'insects', // a ground hunter of lizards + insects + snakes — maps to the proven small-prey bait
    color: 0x7a6a4a, // streaky brown, a shaggy crest
    size: 0.38,
    profile:
      'A ground cuckoo that runs down its prey at over fifteen miles an hour — it can even kill a rattlesnake. It needs little water, wringing out what it needs from its food and shedding salt through a gland by its eye.',
  },
  deserttortoise: {
    id: 'deserttortoise',
    gait: 'walk',
    displayName: 'Desert Tortoise',
    biome: 'desert',
    // The conservation HERO — rare + slow (low flee), a careful catch; the threatened-species beat.
    spawnWeight: 3,
    baseFleeSpeed: 1.6, // the slowest in the game — found + approached, never chased
    detectionRadius: 2.4,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.3,
    bait: 'greens', // wildflowers + fresh growth + cactus
    color: 0x8a7048, // a domed tan-brown shell
    size: 0.34,
    profile:
      'It digs deep burrows that shelter dozens of other desert creatures too, and can go a year or more without drinking — storing water in its bladder against the drought. A keystone of the desert, and threatened.',
  },
  jackrabbit: {
    id: 'jackrabbit',
    gait: 'hop',
    displayName: 'Black-tailed Jackrabbit',
    biome: 'desert',
    spawnWeight: 5,
    baseFleeSpeed: 5.0, // a fast crepuscular bolter (still below the player's top speed)
    detectionRadius: 4.0,
    activityWindow: 'dawn', // crepuscular — assigned to dawn (it also feeds at dusk; the window is one phase)
    tier: 6,
    baseCatchRate: 0.4,
    bait: 'greens',
    color: 0xb0a48a, // sandy-grey, huge black-tipped ears
    size: 0.42,
    profile:
      'Not a rabbit but a hare — born furred and open-eyed. Its huge ears are radiators: blood flushes through them to dump heat into the air, a way to stay cool without sweating away precious water.',
  },
  cottontail: {
    id: 'cottontail',
    gait: 'hop',
    displayName: 'Desert Cottontail',
    biome: 'desert',
    // A calm crepuscular grazer — a second easy catch (the dusk floor-holder).
    spawnWeight: 6,
    baseFleeSpeed: 3.4,
    detectionRadius: 2.8,
    activityWindow: 'dusk',
    tier: 6,
    baseCatchRate: 0.46,
    bait: 'greens',
    color: 0xc2a988, // sandy-buff
    size: 0.32,
    profile:
      'It gets most of its water from the plants it eats, and rests out the furnace of midday in the shade of a bush — feeding instead in the cooler dusk and dawn.',
  },
  kangaroorat: {
    id: 'kangaroorat',
    gait: 'hop',
    displayName: 'Kangaroo Rat',
    biome: 'desert',
    // The NOCTURNAL valve (0.5): the night's calm, common floor-holder — catchable bait-less after dark.
    spawnWeight: 6,
    baseFleeSpeed: 3.2,
    detectionRadius: 2.6,
    activityWindow: 'night',
    tier: 6,
    baseCatchRate: 0.5,
    bait: 'seeds',
    color: 0xd8b070, // sandy-ochre, a white belly
    size: 0.22,
    profile:
      'It never drinks water — ever. It makes all the water it needs chemically, from the dry seeds it eats, and its kidneys are so efficient its urine is almost a paste. The ultimate desert survivor.',
  },
  kitfox: {
    id: 'kitfox',
    gait: 'walk',
    displayName: 'Kit Fox',
    biome: 'desert',
    // The Desert APEX (0.16): the wariest, hardest catch — a nocturnal hunter that melts away.
    spawnWeight: 2,
    baseFleeSpeed: 4.6,
    detectionRadius: 4.4,
    activityWindow: 'night',
    tier: 6,
    baseCatchRate: 0.16,
    bait: 'insects', // a small nocturnal carnivore (kangaroo rats + insects) — maps to the proven small-prey bait
    color: 0xc9b08a, // pale buff-grey, oversized ears
    size: 0.4,
    profile:
      'The smallest fox in North America, built for the desert — oversized ears to hear prey and shed heat, fur on its paw-pads against the hot sand, and little need to drink, taking its water from the prey it catches.',
  },
  // §savanna — the SERENGETI roster (worldwide R1). All biome:'savanna', tier 6 (the difficulty class; the
  // biome's access depth is tier 7). The grazing herds are 'day' (the prey-base); the LION hunts at night
  // (the new MEAT diet); the ELEPHANT is 'any' (active round the clock) — so every phase has ≥1 eligible
  // species (D1b no-exclusion: dawn/night = elephant, +lion at night). Anti-lockout valve = the zebra
  // (greens, a calm common grazer, catchable bait-less). Real co-occurring East-African-plain fauna only
  // (the blender forbidden: NO meerkat [Kalahari], no non-co-occurring padding).
  lion: {
    id: 'lion',
    gait: 'walk',
    displayName: 'Lion',
    biome: 'savanna',
    // The Savanna APEX (0.16): the wariest, hardest catch — the food-web keystone. The new MEAT diet eases
    // it (a lion eats meat — honest); catchable bait-less (> 0), never gated. Hunts at night.
    spawnWeight: 2,
    baseFleeSpeed: 4.6,
    detectionRadius: 4.4,
    activityWindow: 'night',
    tier: 6,
    baseCatchRate: 0.16,
    bait: 'meat', // §savanna — the 6th diet: a lion eats large prey (honest — the kit-fox 'insects' proxy doesn't stretch to a lion)
    color: 0xc99a52, // tawny tan
    size: 0.5,
    profile:
      'A grown male can weigh as much as three people and roar so loud it carries five miles. The pride hunts as a team — the lionesses do most of the work, driving the herd toward the others waiting in the grass.',
  },
  zebra: {
    id: 'zebra',
    gait: 'walk',
    displayName: 'Zebra',
    biome: 'savanna',
    // The Savanna VALVE (0.55 → ~0.59 bait-less, the proven anti-lockout valve rate): a calm, common herd
    // grazer — catchable bait-less so the savanna is never bait-walled (the lion stays the hard catch).
    spawnWeight: 6,
    baseFleeSpeed: 4.2,
    detectionRadius: 3.4,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.55,
    bait: 'greens',
    color: 0xdcd6c8, // pale (the black-and-white stripes read as a light equid at the low-poly scale)
    size: 0.55,
    profile:
      'Every zebra’s stripes are unique, like a fingerprint. In a galloping herd the stripes blur together so a chasing lion can’t fix on a single animal — safety in a moving dazzle.',
  },
  wildebeest: {
    id: 'wildebeest',
    gait: 'walk',
    displayName: 'Wildebeest',
    biome: 'savanna',
    spawnWeight: 5,
    baseFleeSpeed: 4.4,
    detectionRadius: 3.6,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.46,
    bait: 'greens',
    color: 0x5a5048, // dark grey-brown, a black beard
    size: 0.54,
    profile:
      'More than a million wildebeest march the same great loop every year, chasing the rain for fresh grass — the largest land-animal migration on Earth. They all give birth within a few weeks, so the predators can’t take them all.',
  },
  gazelle: {
    id: 'gazelle',
    gait: 'walk',
    displayName: 'Gazelle',
    biome: 'savanna',
    // Fast + skittish (the fastest flee, still below the player's maxSpeed 6 — catchable on foot).
    spawnWeight: 6,
    baseFleeSpeed: 5.2,
    detectionRadius: 4.2,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.4,
    bait: 'greens',
    color: 0xc69a5a, // tan-fawn, a dark side-stripe
    size: 0.38,
    profile:
      'When it spots a hunter, a gazelle “stots” — pronking high into the air on stiff legs. It’s a message: I’ve seen you, and I’m fit enough to outrun you, so don’t waste your energy.',
  },
  giraffe: {
    id: 'giraffe',
    gait: 'walk',
    displayName: 'Giraffe',
    biome: 'savanna',
    spawnWeight: 4,
    baseFleeSpeed: 4.0,
    detectionRadius: 3.8, // tall — it sees far
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.42,
    bait: 'greens', // browses acacia leaves
    color: 0xd9a441, // giraffe tan-orange
    size: 0.5, // ⚠️ modest — the 'giraffe' model's tall legs + long neck amplify the on-screen height
    profile:
      'A giraffe’s neck has exactly seven bones — the same number as in your neck, just much bigger. Its tongue is nearly two feet long and dark blue-black, to strip acacia leaves past the thorns without sunburn.',
  },
  elephant: {
    id: 'elephant',
    gait: 'walk',
    displayName: 'African Elephant',
    biome: 'savanna',
    // 'any' — elephants forage day AND night (round the clock); this holds the dawn/night floor (D1b).
    spawnWeight: 3,
    baseFleeSpeed: 3.4, // big + slow to flee, but very aware
    detectionRadius: 3.8,
    activityWindow: 'any',
    tier: 6,
    baseCatchRate: 0.4,
    bait: 'greens',
    color: 0x8a8a86, // grey
    size: 0.62, // the biggest in the game; the 'elephant' model reads big via bulk, not height
    profile:
      'An elephant’s trunk has around forty thousand muscles — more than your whole body — and can pick up a single blade of grass or push over a tree. The herd is led by the oldest female, who remembers where the water is.',
  },
  ostrich: {
    id: 'ostrich',
    gait: 'bird',
    displayName: 'Ostrich',
    biome: 'savanna',
    spawnWeight: 5,
    baseFleeSpeed: 5.0, // a very fast runner
    detectionRadius: 4.0,
    activityWindow: 'day',
    tier: 6,
    baseCatchRate: 0.44,
    bait: 'seeds', // pecks seeds, shoots + the odd insect — the savanna's granivore
    color: 0x33312e, // the dark male body (pale neck/legs are the model accent)
    size: 0.5,
    profile:
      'The biggest bird alive can’t fly, but it sprints at forty miles an hour — faster than a racehorse — and a single kick can kill a lion. It lays the largest egg of any bird, about two dozen chicken eggs in one shell.',
  },
};

// ===========================================================================
// Spawning + animal AI
// ===========================================================================

/** Biome + time-of-day weighted spawning, with a BOUNDED population. */
export const SPAWN = {
  /** Hard population cap = the fixed animal-pool size. Spawning never grows it. */
  maxAnimals: 12,
  /** Seconds between spawn attempts. */
  intervalSec: 2.5,
  /** Animals spawn on a ring around the player, in [min, max] world units —
   *  never on top of the player (min > the largest detectionRadius so a fresh
   *  spawn doesn't instantly flee), and within roughly a screen's reach. */
  spawnRadiusMin: 6,
  spawnRadiusMax: 14,
  /** Despawn an animal once it's farther than this from the player (off-screen
   *  cleanup that recycles its pool slot). */
  despawnRadius: 22,
} as const;

/** Roaming AI feel. */
export const ANIMAL = {
  /** Collision/visual half-extent used for biome containment, world units. */
  radius: 0.3,
  /** WANDER random-walk speed, world units/sec (a slow amble). */
  wanderSpeed: 1.2,
  /** How often WANDER picks a fresh heading, seconds. */
  wanderRetargetSec: 2.0,
  /** Hysteresis: once fleeing, keep fleeing until the player is detectionRadius +
   *  this buffer away — so an animal at the threshold doesn't flicker state. */
  fleeReleaseBuffer: 1.5,
  /** WARY: a calm animal this far outside its detection radius stops, looks at the player and gives them time to slow
   *  down. Stealth shrinks this margin with the radius itself. It never changes when an animal flees. World units. */
  waryMargin: 5,
} as const;

/**
 * §4.6 D2 (i) — the ETHOGRAM behavior engine. A calm animal (aiState 'wander') cycles a small set of
 * behavior states; the state sets the step SPEED, and the existing speed-driven gait responds for free
 * (rest → idle, forage → slow walk, locomote → walk). ⚠️ Slice (i) shipped ONE default budget; slice (ii)
 * adds the PER-SPECIES weights (below) on the SAME engine. Pure data — no magic numbers in the SM.
 */
export const ETHOGRAM = {
  /** The DEFAULT time-budget over the calm states (relative weights; the picker normalizes). The
   *  fallback for any species not tagged in SPECIES_BEHAVIOR — forage-leaning with rest + the odd scan. */
  defaultBudget: { rest: 0.25, forage: 0.4, vigilance: 0.15, locomote: 0.2 },
  /** §4.6 D2 (ii) — the per-CHARACTER archetype budgets. A species' behavioural signature comes from its weighting:
   *  the wader stand-scans then feeds; the grazer crops with vigilance-lifts; the darter is restless;
   *  the songbird perches/rests; the ambusher watches then strikes. Assigned per species below. */
  budgets: {
    grazer: { rest: 0.15, forage: 0.5, vigilance: 0.25, locomote: 0.1 },
    darter: { rest: 0.1, forage: 0.45, vigilance: 0.15, locomote: 0.3 },
    wader: { rest: 0.1, forage: 0.4, vigilance: 0.4, locomote: 0.1 },
    songbird: { rest: 0.4, forage: 0.3, vigilance: 0.2, locomote: 0.1 },
    ambusher: { rest: 0.15, forage: 0.35, vigilance: 0.4, locomote: 0.1 },
  },
  /** FORAGE amble speed (world u/s) — a head-down potter, slower than the wander locomote (1.2). */
  forageSpeed: 0.55,
  /** Per-state dwell range [minSec, maxSec] — how long a state holds before the next is rolled. */
  dwell: {
    rest: [2.5, 5.0],
    forage: [2.0, 4.0],
    vigilance: [0.8, 2.0],
    locomote: [1.5, 3.0],
  },
} as const;

/** §4.6 D2 (ii) — a calm time-budget over the four ethogram states (relative weights; the picker
 *  normalizes). Shape shared by ETHOGRAM.defaultBudget / .budgets / a species' SPECIES_BEHAVIOR budget. */
export type EthogramBudget = { rest: number; forage: number; vigilance: number; locomote: number };

/** §4.6 D2 (ii) — a species' SIGNATURE behaviour (the signature beat the render layer plays + D3 will read).
 *  HONEST + species-level: only a species with a REAL signature is tagged; 'none' is the honest default. */
export type SignatureKind = 'none' | 'bob' | 'wag';

/** §4.6 D2 (ii) — the SIGNATURE render motion tuning (the gentle signature beat, layered on the gait; it
 *  collapses to neutral under ?freeze so the L2 capture is byte-stable). A small bob (dipper) / tail-wag
 *  roll (wagtail) — characterful, NOT twitchy. The motion lives in src/rendering/signature.ts. */
export const SIGNATURE = {
  freqHz: 1.6, // the bob/wag cadence (Hz)
  bobAmplitude: 0.11, // 'bob' — extra vertical bob (world units), added to the gait bob
  wagAmplitude: 0.16, // 'wag' — lateral tail-wag roll (radians, about the forward axis)
} as const;

/**
 * §4.6 D2 (ii) — the PER-SPECIES character: each tagged species' time-budget archetype + its signature.
 * Additive DATA (the data-slice pattern, like SEASONAL_FLORA) — a species not listed runs the DEFAULT
 * budget + 'none' (honest omission; most animals have no quirk). No per-species CODE: the pure slice-(i)
 * SM reads the budget; the render reads the signature. The "heron" archetype is realised by the estuary
 * WADERS (stand-scan-then-feed). ⚠️ Signatures stay honest: only the dipper bobs and the wagtail wags.
 */
export const SPECIES_BEHAVIOR: Partial<Record<SpeciesId, { budget?: EthogramBudget; signature?: SignatureKind }>> = {
  // Grazers — crop (forage) with frequent vigilance-lifts.
  rabbit: { budget: ETHOGRAM.budgets.grazer },
  roedeer: { budget: ETHOGRAM.budgets.grazer },
  reddeer: { budget: ETHOGRAM.budgets.grazer },
  mountainhare: { budget: ETHOGRAM.budgets.grazer },
  brentgoose: { budget: ETHOGRAM.budgets.grazer },
  redgrouse: { budget: ETHOGRAM.budgets.grazer },
  ptarmigan: { budget: ETHOGRAM.budgets.grazer },
  capercaillie: { budget: ETHOGRAM.budgets.grazer },
  // Darters — dart-and-forage, restless, little rest.
  fieldmouse: { budget: ETHOGRAM.budgets.darter },
  watervole: { budget: ETHOGRAM.budgets.darter },
  redsquirrel: { budget: ETHOGRAM.budgets.darter },
  pinemarten: { budget: ETHOGRAM.budgets.darter },
  // Waders — the "heron" read: stand-scan (vigilance) then feed.
  curlew: { budget: ETHOGRAM.budgets.wader },
  redshank: { budget: ETHOGRAM.budgets.wader },
  oystercatcher: { budget: ETHOGRAM.budgets.wader },
  avocet: { budget: ETHOGRAM.budgets.wader },
  dunlin: { budget: ETHOGRAM.budgets.wader },
  knot: { budget: ETHOGRAM.budgets.wader },
  turnstone: { budget: ETHOGRAM.budgets.wader },
  goldenplover: { budget: ETHOGRAM.budgets.wader },
  // §migration — the estuary waders (stand-scan then feed) + the grazing/dabbling wildfowl (crop + lift).
  bartailedgodwit: { budget: ETHOGRAM.budgets.wader },
  greyplover: { budget: ETHOGRAM.budgets.wader },
  sanderling: { budget: ETHOGRAM.budgets.wader },
  shelduck: { budget: ETHOGRAM.budgets.wader },
  ringedplover: { budget: ETHOGRAM.budgets.wader },
  // §desert — D2 heat-avoidance character (FREE — reuses the proven archetype budgets): the perched
  // shade-resting wren (songbird, high rest), the restless ground hunters (darter), the slow grazers, the
  // wary nocturnal fox (ambusher, high vigilance).
  cactuswren: { budget: ETHOGRAM.budgets.songbird },
  roadrunner: { budget: ETHOGRAM.budgets.darter },
  deserttortoise: { budget: ETHOGRAM.budgets.grazer },
  jackrabbit: { budget: ETHOGRAM.budgets.grazer },
  cottontail: { budget: ETHOGRAM.budgets.grazer },
  kangaroorat: { budget: ETHOGRAM.budgets.darter },
  kitfox: { budget: ETHOGRAM.budgets.ambusher },
  // §savanna — D2: the wary apex hunter (ambusher, high vigilance); the grazing herds graze with
  // vigilance-lifts (grazer) — the proven archetype budgets, reused.
  lion: { budget: ETHOGRAM.budgets.ambusher },
  zebra: { budget: ETHOGRAM.budgets.grazer },
  wildebeest: { budget: ETHOGRAM.budgets.grazer },
  gazelle: { budget: ETHOGRAM.budgets.grazer },
  giraffe: { budget: ETHOGRAM.budgets.grazer },
  elephant: { budget: ETHOGRAM.budgets.grazer },
  ostrich: { budget: ETHOGRAM.budgets.grazer },
  wigeon: { budget: ETHOGRAM.budgets.grazer },
  pintail: { budget: ETHOGRAM.budgets.grazer },
  // Songbirds — perch + rest, brief foraging forays.
  robin: { budget: ETHOGRAM.budgets.songbird },
  linnet: { budget: ETHOGRAM.budgets.songbird },
  twite: { budget: ETHOGRAM.budgets.songbird },
  coaltit: { budget: ETHOGRAM.budgets.songbird },
  crestedtit: { budget: ETHOGRAM.budgets.songbird },
  crossbill: { budget: ETHOGRAM.budgets.songbird },
  stonechat: { budget: ETHOGRAM.budgets.songbird },
  snowbunting: { budget: ETHOGRAM.budgets.songbird },
  // Ambushers — watch (vigilance) then strike.
  kingfisher: { budget: ETHOGRAM.budgets.ambusher },
  otter: { budget: ETHOGRAM.budgets.ambusher },
  // The SIGNATURES (the signature beat) — honest, species-level, and rare.
  dipper: { budget: ETHOGRAM.budgets.ambusher, signature: 'bob' }, // dippers bob at the water's edge
  greywagtail: { budget: ETHOGRAM.budgets.darter, signature: 'wag' }, // wagtails wag their tails
};

// ===========================================================================
// Stealth + detection (PR #6 — an ISOLABLE layer ON TOP of the #4 values)
// ===========================================================================

/**
 * Stealth tunes the species detectionRadius DOWN; it never edits the #4 base
 * values. The effective radius = baseDetectionRadius * stealthFactor, where
 * stealthFactor ∈ [0,1] and === 1 reproduces PR #4 behaviour exactly (the
 * load-bearing invariant). The factor is the product of the active multipliers
 * below (all < 1), clamped to [0,1].
 */
export const STEALTH = {
  /** Detection-radius multiplier while the player is inside a hiding spot. */
  coverFactor: 0.45,
  /** Detection-radius multiplier while the player is SNEAKING (moving slowly). */
  movementFactor: 0.6,
  /**
   * "Sneaking" is derived from the player's CURRENT speed (no separate movement
   * mode exists — see PR #6 recon): at/below this fraction of maxSpeed the player
   * counts as sneaking. Standing still or a light joystick deflection sneaks;
   * full-tilt movement does not.
   */
  sneakSpeedFrac: 0.45,
} as const;

/** Ecology-appropriate cover shape per biome — the renderer dispatches on this so
 *  cover looks like the place (no grass in a marsh). Stealth treats every kind the
 *  same (isInCover is geometry-only). */
export type CoverKind = 'grass' | 'ferns' | 'reeds' | 'rocks';

/** A hiding-spot (cover) prop — DATA. A player within `radius` of (x, y) is "in
 *  cover" (any kind). Same discipline as the species table. */
export interface HidingSpotDef {
  biome: BiomeId;
  x: number;
  y: number;
  radius: number;
  kind: CoverKind;
}

/** FIXED hiding spots — the FREE cover baseline per biome (Nets & Gear slice C). The
 *  uniform 5/biome was REDUCED to make cover sparser + stealth more deliberate, and to
 *  open up the HIGHLANDS (fewest spots) — the "open ground" condition the throwing net
 *  (B1) keys off. A FREE baseline stays in EVERY biome (never zero) so the anti-lockout
 *  valve holds: the easiest species stays bait-less catchable by sneaking from this
 *  baseline (pinned by the L1 approach guard). Beyond the baseline, cover is
 *  PROVISIONED — deploy a portable HIDE where you need it (see HIDE). Meadow grass,
 *  Woodland ferns, Wetland reeds, Highlands boulders. */
export const HIDING_SPOTS: readonly HidingSpotDef[] = [
  // Meadow — tall grass ([-20,20]²): a spread of 3 (SW / NE / centre).
  { biome: 'meadow', x: -8, y: -6, radius: 2.2, kind: 'grass' },
  { biome: 'meadow', x: 10, y: 8, radius: 2.4, kind: 'grass' },
  { biome: 'meadow', x: 1, y: 3, radius: 1.8, kind: 'grass' },
  // Woodland — bracken ferns (x∈[-20,20], y∈[20,60]); clear of the badger sett.
  { biome: 'woodland', x: -12, y: 28, radius: 2.2, kind: 'ferns' },
  { biome: 'woodland', x: 12, y: 50, radius: 2.4, kind: 'ferns' },
  { biome: 'woodland', x: 3, y: 44, radius: 1.8, kind: 'ferns' },
  // Wetland — water's-edge reeds (x∈[20,60], y∈[-20,20]).
  { biome: 'wetland', x: 28, y: -6, radius: 2.2, kind: 'reeds' },
  { biome: 'wetland', x: 52, y: -10, radius: 2.4, kind: 'reeds' },
  { biome: 'wetland', x: 44, y: -2, radius: 1.8, kind: 'reeds' },
  // Highlands — boulders / scree (x∈[20,60], y∈[20,60]): the OPENEST biome, just 2
  // spots (open + precious, NOT barren — stealth stays a tool, the throwing net stays
  // valuable not mandatory).
  { biome: 'highlands', x: 30, y: 32, radius: 2.2, kind: 'rocks' },
  { biome: 'highlands', x: 50, y: 46, radius: 2.0, kind: 'rocks' },
  // Riverbank — bankside reeds (x∈[20,60], y∈[60,100]), clear of the river band (y≈74-86):
  // 3 spots (cover-rich, like the wetland — NOT open, so the dip-net not the throwing net is
  // the biome's tool). Reuses the wetland reed render.
  { biome: 'riverbank', x: 28, y: 68, radius: 2.2, kind: 'reeds' },
  { biome: 'riverbank', x: 50, y: 70, radius: 2.0, kind: 'reeds' },
  { biome: 'riverbank', x: 35, y: 92, radius: 2.4, kind: 'reeds' },
  // Coast — marram grass on the dunes/beach (x∈[20,60], y∈[100,123], clear of the sea): just 2
  // spots (an OPEN biome, like the Highlands — so the throwing net's open-ground reach applies on
  // the beach, while the sea makes the dip-net matter: Coast is where BOTH biome nets shine).
  // Reuses the meadow grass render.
  { biome: 'coast', x: 30, y: 108, radius: 2.2, kind: 'grass' },
  { biome: 'coast', x: 50, y: 114, radius: 2.0, kind: 'grass' },
  // Moor (§4.2) — tussocks of moor-grass on the open heather (x∈[60,100], y∈[20,60]): just 2
  // spots, an OPEN biome like the Highlands/Coast (so the throwing net's open-ground reach shines
  // on the moor) and DRY (no water — no dip-net here). Reuses the meadow grass render.
  { biome: 'moor', x: 72, y: 34, radius: 2.2, kind: 'grass' },
  { biome: 'moor', x: 90, y: 48, radius: 2.0, kind: 'grass' },
  // Pine Forest (§4.2) — forest-floor bracken (reuses the woodland fern render). The TALL pines are a
  // SEPARATE visual scatter (atmosphere); the cover is the usual LOW spots, so the stealth is unchanged.
  { biome: 'pineforest', x: -10, y: 72, radius: 2.2, kind: 'ferns' },
  { biome: 'pineforest', x: 10, y: 90, radius: 2.0, kind: 'ferns' },
  // Cave (§4.2) — rocks read as stalagmites/boulders in the dark (reuses the highlands 'rocks' kind);
  // grey rock on the near-black ground reads cave + keeps good contrast. Clear of the NE pool.
  { biome: 'cave', x: 72, y: 74, radius: 2.2, kind: 'rocks' },
  { biome: 'cave', x: 78, y: 92, radius: 2.0, kind: 'rocks' },
  // Tidal/Saltmarsh (§4.2) — saltmarsh grass tussocks (reuses the meadow grass render). Clear of the pools.
  { biome: 'tidal', x: 72, y: 110, radius: 2.2, kind: 'grass' },
  { biome: 'tidal', x: 90, y: 128, radius: 2.0, kind: 'grass' },
  // Alpine/Montane (§4.2) — ⚠️ ONE sparse boulder cluster (x∈[100,140], y∈[20,60]): the LOWEST cover in
  // the game. The exposure IS the difficulty — the open scree leaves the wary species nowhere to hide;
  // this single 'rocks' foothold is the apex's mastery loop (close in from it, the net does the rest).
  // The TAME snow-bunting valve needs no cover at all (wariness, not cover, is the dial). Reuses 'rocks'.
  { biome: 'alpine', x: 120, y: 40, radius: 2.2, kind: 'rocks' },
  // §hedgerow — the corridor IS cover (a dense hedge): 3 grass-tangle spots along the thin ribbon
  // (x∈[-20,20], y∈[-28,-20]) → NOT an "open" biome (the opposite of the highlands). Small radii fit the
  // 8-deep ribbon; they hug the SIDES so the traversable centre lane reads clear.
  { biome: 'hedgerow', x: -12, y: -24, radius: 1.8, kind: 'grass' },
  { biome: 'hedgerow', x: 12, y: -24, radius: 1.8, kind: 'grass' },
  { biome: 'hedgerow', x: 0, y: -25, radius: 1.6, kind: 'grass' },
  // §hedgerow — the Hazel Copse (x∈[-20,20], y∈[-68,-28]): 3 understory-fern spots (a shaded coppice).
  { biome: 'copse', x: -11, y: -38, radius: 2.2, kind: 'ferns' },
  { biome: 'copse', x: 12, y: -58, radius: 2.4, kind: 'ferns' },
  { biome: 'copse', x: 2, y: -50, radius: 1.8, kind: 'ferns' },
  // §migration — the ESTUARY is an OPEN mudflat (≤ OPEN_BIOME_COVER_MAX → the throwing-net biome, like the
  // coast): a SINGLE saltmarsh tussock at the landward edge is its only cover. The flat reads bare — the
  // legibility is trivial (open mud), and the swing (bare summer / thronged winter) is the render story.
  { biome: 'estuary', x: 108, y: 108, radius: 2.0, kind: 'grass' },
  // §desert — the OPEN Sonoran: just TWO sparse rock outcrops (≤ OPEN_BIOME_COVER_MAX → the throwing-net
  // biome; legibility is free on open sand, like the estuary — NOT the pine/hedgerow hiding problem).
  { biome: 'desert', x: -9, y: 112, radius: 2.0, kind: 'rocks' },
  { biome: 'desert', x: 10, y: 130, radius: 2.0, kind: 'rocks' },
  // §savanna — the OPEN grass plain: just TWO sparse cover spots (≤ OPEN_BIOME_COVER_MAX → the throwing-net
  // biome; legibility is free on the open plain — the acacia trees are atmosphere, not cover).
  { biome: 'savanna', x: -8, y: 152, radius: 2.0, kind: 'grass' },
  { biome: 'savanna', x: 9, y: 170, radius: 2.0, kind: 'grass' },
];

/** The portable HIDE (Nets & Gear slice C) — naturalist gear you DEPLOY at your
 *  position to make cover where there is none (esp. the open Highlands). LATERAL: it
 *  gives the SAME cover stealth as a fixed spot (STEALTH.coverFactor ×0.45) — cover
 *  where you CHOOSE it, never a catch-rate boost. Owned as baseline gear; the
 *  deployment is TRANSIENT (re-placed each session, like a deployed lure — no schema). */
export const HIDE = {
  /** Cover radius of a deployed hide, world units (matches the baseline spot radii). */
  radius: 2.2,
  displayName: 'Portable Hide',
  flavor: 'A folding canvas hide — set it down and wait unseen, even on open ground.',
} as const;

/** A water region (a pond), world units. */
export interface WaterDef {
  biome: BiomeId;
  x: number;
  y: number;
  radius: number;
}

/** WATER terrain (Nets & Gear slice W). The wetland's pond — the FIRST modelled water:
 *  the PLAYER can't enter it (a movement barrier), but animals can, and the FROG flees
 *  INTO it (fleesToWater) out of the hand net's reach. The dip-net (B1) — a longer-reach
 *  net — is what reaches across. Sited in the wetland's open north-centre (cell
 *  x∈[20,60], y∈[-20,20]), clear of spawn, the supply post (55,-14), the reeds, and the
 *  x=20 entry; radius 6 leaves a real gap (a centre-fled frog sits ~6 > the hand net's
 *  reach 2.6 from any shore). Zero-asset (a flat teal disc). */
export const WATER: readonly WaterDef[] = [
  { biome: 'wetland', x: 40, y: 8, radius: 6 },
  // Riverbank (§4.2) — a flowing RIVER reach: three overlapping #55 discs forming a
  // continuous E-W band across the cell (reuses the disc barrier/slide/flee VERBATIM; the
  // render draws it as a connected band). The water vole flees into it (the dip-net answers).
  { biome: 'riverbank', x: 30, y: 80, radius: 6 },
  { biome: 'riverbank', x: 40, y: 80, radius: 6 },
  { biome: 'riverbank', x: 50, y: 80, radius: 6 },
  // Coast (§4.2) — the SEA: a LARGE #55 region of overlapping discs along the cell's OUTER
  // (north / world-boundary) edge, covering the seaward half (y≈123-140). It sits well clear of
  // the y=100 seam to the Riverbank — the beach (y≈100-123) stays walkable. The disc barrier /
  // slide / flee are reused VERBATIM (the sea is the disc mechanic scaled up — visual, not new);
  // the grey seal slips into it (the apex water-diver — the dip-net's biggest moment).
  { biome: 'coast', x: 28, y: 132, radius: 9 },
  { biome: 'coast', x: 40, y: 132, radius: 9 },
  { biome: 'coast', x: 52, y: 132, radius: 9 },
  // Cave (§4.2) — an underground POOL (the eel's home; reuses the #55 disc verbatim — barrier/slide/
  // flee). Tucked in the cell's NE so the SW stays dry to roam; the eel flees INTO it (fleesToWater).
  { biome: 'cave', x: 88, y: 90, radius: 5 },
  // Tidal/Saltmarsh (§4.2) — brackish tidal pools + mudflat channels (the #55 discs reused as scattered
  // pools; barrier/slide/flee). Sited E/N so the SW mud stays dry to roam; the waders work the edges.
  { biome: 'tidal', x: 88, y: 112, radius: 5 },
  { biome: 'tidal', x: 92, y: 128, radius: 5 },
  { biome: 'tidal', x: 74, y: 132, radius: 4 },
  // §migration — the ESTUARY: broad tidal SHEETS along the seaward (east/outer) edge (the #55 discs reused
  // as the open water; barrier/slide/flee verbatim). Sited E/N so the landward mudflat (the play space,
  // x≈100-126 by the tidal seam) stays dry to roam — the waders work the exposed flat, the water at its edge.
  { biome: 'estuary', x: 134, y: 116, radius: 9 },
  { biome: 'estuary', x: 132, y: 132, radius: 9 },
  { biome: 'estuary', x: 118, y: 136, radius: 7 },
];

/** Frog flee-to-water steering (slice W): how strongly a fleeing frog's heading is
 *  blended TOWARD the nearest water centre vs straight away from the player (0 = away,
 *  1 = at the water). Enough to make for the pond, not so much it ignores the player. */
export const WATER_FLEE_BIAS = 0.6;

/** Render of the water disc — a flat translucent teal plane (zero-asset). */
export const WATER_RENDER = {
  color: 0x2f6f78,
  /** Ground offset so it sits just above the grid, below the props. */
  y: 0.02,
  /** Each pond lies this much lower than the one before, so that two that meet are not painted twice. */
  yStep: 0.001,
  opacity: 0.78,
} as const;

/**
 * The order in which everything flat on the ground is drawn: over the ground and the props (0), and under the player and
 * the animals (10). See src/rendering/groundLayers.ts for why the order, and not the height, decides.
 */
export const GROUND_ORDER = { snow: 1, patch: 2, print: 3, water: 4, glint: 5, propShadow: 6, fog: 7, castShadow: 8, ring: 9 } as const;

/** How water moves: small glints that open and close, spread over each pond. Render only. */
export const WATER_GLINT = {
  color: 0xcff3f2,
  opacity: 0.4,
  /** Glints for each unit of a pond's radius. */
  perRadius: 4,
  length: 0.5,
  width: 0.035,
  /** How often a glint opens, times a second. */
  hz: 0.16,
  /** The pale line of the shore: its width (world units) and opacity. */
  shore: 0.14,
  shoreOpacity: 0.3,
} as const;

/** The disc behind each soft patch and shadow: corners round the rim, and rings for the fade. Render only. */
export const SOFT_DISC = { corners: 28, rings: 6 } as const;

/** Soft shadows on the ground, under the cast and under everything that stands. Render only. */
export const SHADOW = {
  color: 0x0c1a26,
  castOpacity: 0.3,
  propOpacity: 0.2,
  /** Just above the snow. */
  y: 0.035,
  corners: 24,
  /** The shadow of the cast against the size of its model, and the least size. */
  castScale: 0.62,
  castMin: 0.22,
  /** How far a cover's shadow reaches past its props, as a share of its radius. */
  cover: 0.75,
} as const;

/** Footprints: in the snow and on soft ground, the player and the animals leave a trail that fades. Render only. */
export const PRINTS = {
  /** All prints that can be seen at once. The oldest make room. */
  max: 320,
  color: 0x1c3448,
  opacity: 0.3,
  y: 0.032,
  corners: 7,
  /** How long a print lasts, and over which last part it shrinks away, seconds. */
  lifeSec: 16,
  fadeSec: 4,
  player: { step: 0.62, side: 0.13, width: 0.085, length: 0.15 },
  animal: { step: 0.42, side: 0.1, width: 0.055, length: 0.075 },
  /** The lands whose ground is soft all year. Snow makes the others soft in winter. */
  soft: ['wetland', 'coast', 'tidal', 'estuary', 'desert'] as readonly BiomeId[],
} as const;

/**
 * The colour of the light over a whole day, as a share of full daylight for red, green and blue (linear). `at` is the
 * part of the cycle (TIME), and the light moves evenly from one to the next. The land and the animals change together,
 * so an animal stands out as much at night as by day.
 */
export const DAYLIGHT: readonly { at: number; r: number; g: number; b: number }[] = [
  { at: 0, r: 1, g: 0.91, b: 0.83 }, // dawn, a little warm
  { at: 0.17, r: 1, g: 1, b: 1 }, // day
  { at: 0.46, r: 1, g: 1, b: 1 },
  { at: 0.56, r: 1, g: 0.72, b: 0.68 }, // dusk, rose
  { at: 0.7, r: 0.52, g: 0.6, b: 0.88 }, // night, blue, and light enough to play by
  { at: 0.9, r: 0.52, g: 0.6, b: 0.88 },
];

/** How fast the light changes when the player enters or leaves the cave, times a second. */
export const DAYLIGHT_EASE = 2;

/** What lies on the open ground of each land (src/rendering/GroundDetail.ts). Counts are for a whole biome, and `flowers` counts groups. */
export const GROUND_DETAIL = {
  /** Nothing stands this close to water, world units. */
  waterMargin: 0.5,
  patch: {
    count: 13,
    light: 0xfff6d8,
    lightOpacity: 0.1,
    dark: 0x06202c,
    darkOpacity: 0.14,
    minRadius: 2.2,
    maxRadius: 5.5,
    /** How round a patch is. */
    squash: 0.7,
    y: 0.031,
  },
  tuft: {
    bladeRadius: 0.05,
    bladeHeight: 0.4,
    lean: 0.38,
    minScale: 0.55,
    /** The blades against the ground they grow from: a shade lighter or darker. */
    shade: { spring: 2.1, summer: 2.1, autumn: 0.8, winter: 0.62 } as Record<Season, number>,
    /** The share of the tufts that shows. Snow covers many. */
    share: { spring: 1, summer: 1, autumn: 0.8, winter: 0.45 } as Record<Season, number>,
  },
  pebble: { color: 0x8d9299, grey: 0.35, minRadius: 0.05, maxRadius: 0.17, flat: 0.55 },
  /** Flowers grow in little groups: how many together, and how far apart. */
  flower: { radius: 0.06, height: 0.17, shade: 0.85, together: 5, apart: 0.7 },
  land: {
    meadow: { tufts: 420, pebbles: 36, flowers: 26 },
    woodland: { tufts: 300, pebbles: 50, flowers: 6 },
    wetland: { tufts: 380, pebbles: 24, flowers: 8 },
    highlands: { tufts: 160, pebbles: 150, flowers: 0 },
    riverbank: { tufts: 320, pebbles: 90, flowers: 12 },
    coast: { tufts: 60, pebbles: 200, flowers: 0 },
    moor: { tufts: 420, pebbles: 70, flowers: 0 },
    pineforest: { tufts: 220, pebbles: 50, flowers: 0 },
    cave: { tufts: 0, pebbles: 160, flowers: 0 },
    tidal: { tufts: 160, pebbles: 90, flowers: 0 },
    alpine: { tufts: 60, pebbles: 240, flowers: 0 },
    hedgerow: { tufts: 200, pebbles: 24, flowers: 8 },
    copse: { tufts: 240, pebbles: 24, flowers: 8 },
    estuary: { tufts: 60, pebbles: 110, flowers: 0 },
    desert: { tufts: 60, pebbles: 200, flowers: 0 },
    savanna: { tufts: 460, pebbles: 40, flowers: 0 },
  } as Record<BiomeId, { tufts: number; pebbles: number; flowers: number }>,
} as const;

/** Procedural tall-grass cluster look (render-only, zero assets). */
export const HIDING_RENDER = {
  /** Blades per cluster. */
  bladeCount: 10,
  /** Blade height + base radius, world units. */
  bladeHeight: 1.2,
  bladeRadius: 0.07,
  /** Fraction of the spot radius the blades fill. */
  spread: 0.82,
  /** Tall-grass green. */
  color: 0x4e7d3a,
} as const;

/** Woodland bracken — low arching fronds (shorter than grass, tilted outward so it
 *  reads as understory, not upright blades). Built like the grass cluster. */
export const FERN_RENDER = {
  frondCount: 9,
  frondHeight: 0.7,
  frondRadius: 0.05,
  spread: 0.85,
  /** Outward tilt (radians) so fronds arch low rather than stand up. */
  tiltRad: 0.55,
  color: 0x3e6b2f,
} as const;

/** Wetland reeds — tall, thin VERTICAL blades, a few topped with a brown cattail. */
export const REED_RENDER = {
  bladeCount: 9,
  bladeHeight: 1.6,
  bladeRadius: 0.045,
  spread: 0.78,
  color: 0x6b7d4a,
  /** A cattail head caps every Nth reed. */
  cattailEvery: 3,
  cattailHeight: 0.22,
  cattailRadius: 0.085,
  cattailColor: 0x6b4a2a,
} as const;

/** Highlands boulders / scree — a ground-hugging cluster of low grey rocks whose
 *  sizes vary deterministically with index (no RNG). */
export const ROCK_RENDER = {
  rockCount: 7,
  spread: 0.8,
  minSize: 0.22,
  maxSize: 0.52,
  /** Height-to-width ratio — rocks are squashed, not cubes. */
  heightRatio: 0.7,
  color: 0x8a8f97,
} as const;

/**
 * §4.2 PINE FOREST — the dense-canopy SCATTER (the 1st tall geometry). A biome-wide grove of
 * zero-asset procedural pines (a thin trunk cylinder + a conical canopy), placed on a deterministic
 * jittered grid (no RNG → L2-stable), built ONCE as two INSTANCED meshes (~2 draw calls for the whole
 * forest). ⚠️ VISUAL ATMOSPHERE ONLY — NOT cover, NOT collision; the sim never sees the trees.
 * Legibility: entities draw OVER the trees (ENTITY_RENDER_ORDER), so a pine can never hide a catch.
 */
export const PINE_RENDER = {
  /** Candidate grid resolution across the cell (gridN² candidates, minus the clearing → ~trees). */
  gridN: 8,
  /** Per-candidate positional jitter as a fraction of a grid cell (deterministic hash, not RNG). */
  jitter: 0.42,
  /** A CLEARING at the cell centre (radius, world units) kept tree-free — the play space + the supply
   *  post sit here; density rises toward the edges (the trees FRAME, never COVER, the gameplay). */
  clearingRadius: 6.0,
  /** MODEST height band (world units) — ~1.5–2× the ~1.1u player: a canopy band ABOVE the entities,
   *  a *suggestion* of density, not photoreal 15 m conifers (which would bury the play). */
  minHeight: 1.6,
  maxHeight: 2.4,
  /** Trunk: a thin cylinder; height is this fraction of the total, the canopy takes the rest. */
  trunkRadius: 0.08,
  trunkFraction: 0.32,
  trunkColor: 0x4a3525, // bark brown
  /** Canopy: a single tall cone (the conifer silhouette), this fraction of the trunk-top radius. */
  canopyRadius: 0.62,
  canopyColor: 0x223f2c, // deep needle-green (a touch lighter than the ground so it reads)
} as const;

/** §hedgerow — the HEDGE that LINES the corridor: a dense row of low bramble/hawthorn bushes across the
 *  ribbon, with a clear central LANE (a gap you walk through, meadow ↔ copse). ⚠️ Pine #109 legibility:
 *  the entities ship depthTest:false (they composite OVER world props), so a bush can NEVER hide a catch;
 *  and the lane keeps the traversable centre clear. Instanced (one draw call), deterministic (a sin-hash). */
export const HEDGE_RENDER = {
  gridN: 11, // candidate columns across the 40-wide ribbon (dense — it's a hedge)
  rowsN: 3, // candidate rows across the thin (8-deep) band
  jitter: 0.5, // positional jitter (fraction of a grid step; a sin-hash, not RNG)
  laneHalf: 6.0, // half-width of the clear central walk-through gap (|x| < laneHalf kept bush-free)
  minHeight: 1.1, // hedge height band (world units) — a low wall of green, ~the player's height
  maxHeight: 1.6,
  bushRadius: 1.0, // a rounded bush canopy (× height-scaled)
  color: 0x35562a, // a bramble/hawthorn green (a touch darker than the hedgerow ground)
} as const;

/** §hedgerow — the HAZEL COPSE: a small isolated stand of multi-stem hazel (a rounded canopy on a short
 *  stem), with a CLEARING at the centre (the play space). Distinct from the conifer Pine + the dense
 *  Woodland — a sparse deciduous REMNANT. Instanced + deterministic; entities draw over it. */
export const COPSE_RENDER = {
  gridN: 6,
  jitter: 0.46,
  clearingRadius: 6.0, // a clear coppice glade at the cell centre (the play space)
  minHeight: 1.8,
  maxHeight: 2.6,
  trunkRadius: 0.07,
  trunkFraction: 0.34,
  trunkColor: 0x6a5236, // pale hazel bark
  canopyRadius: 0.95, // a broad rounded deciduous canopy (a sphere, not a cone)
  canopyColor: 0x35602c, // fresh hazel-leaf green (lighter + warmer than the conifer)
} as const;

/** §desert — the SONORAN DESERT scatter: sparse saguaro cacti + low boulders on a deterministic jittered
 *  grid. Instanced (2–3 draw calls); matrices set once, no per-frame cost. FAR sparser than the pine
 *  scatter — open desert reads easily (legibility is free). Static; the locked fog veils it until open. */
export const DESERT_RENDER = {
  cactus: {
    gridN: 3,
    jitter: 0.6,
    minHeight: 5,
    maxHeight: 8,
    radius: 0.4,
    color: 0x4a7c3a, // saguaro green
    armLen: 1.5,
    skipThreshold: 0.2, // hash < this → skip (thins the grid to ~7 saguaros)
  },
  rock: {
    gridN: 3,
    jitter: 0.7,
    minSize: 0.8,
    maxSize: 1.6,
    color: 0x9a8a72, // warm tan boulder
    skipThreshold: 0.45, // hash < this → skip (thins to ~5 boulders)
  },
} as const;

/** §savanna — the AFRICAN SAVANNA scatter: SPARSE iconic flat-topped acacia trees on a deterministic
 *  jittered grid. An acacia = a thin tall trunk + a WIDE FLAT canopy disc (the umbrella crown — the
 *  unmistakable savanna silhouette). Instanced (2 draw calls); matrices set once, no per-frame cost.
 *  Like the desert, FAR sparser than the pine scatter — the open plain reads easily (legibility is
 *  free). Static; the locked fog veils it until the savanna opens. ⚠️ ATMOSPHERE ONLY — not cover,
 *  not collision; entities draw OVER it (a tree can never hide a catch). Deterministic (a sin-hash). */
export const SAVANNA_RENDER = {
  gridN: 3,
  jitter: 0.6,
  /** Acacia height band (world units) — tall iconic trees that FRAME the open plain. */
  minHeight: 4.5,
  maxHeight: 6.5,
  /** Trunk: a thin tall cylinder; height is this fraction of the total, the crown sits on top. */
  trunkRadius: 0.18,
  trunkFraction: 0.78, // most of the height is bare trunk → the high flat umbrella read
  trunkColor: 0x6b5340, // acacia bark brown
  /** Canopy: a WIDE FLAT disc (a squashed cylinder) — the umbrella crown. radius in world units. */
  canopyRadius: 2.2,
  canopyThickness: 0.55, // flat (a disc, not a ball) — the flat-topped silhouette
  canopyColor: 0x5a6b3a, // dusty acacia green
  skipThreshold: 0.18, // hash < this → skip (thins the 3×3 grid to ~5–9 trees)
} as const;

/** A Field Supply post — a walk-in building (§12 1b-revise). One per biome; it only
 *  exists (renders + opens) once the biome is unlocked. Walking into `radius`
 *  (a proximity zone, NOT a wall — no collision) opens the Field Supply panel. */
export interface SupplyPostDef {
  biome: BiomeId;
  x: number;
  y: number;
  radius: number;
}

/** One post per biome, placed clear of spawn (0,0), cover, and the badger sett. */
export const SUPPLY_POSTS: readonly SupplyPostDef[] = [
  { biome: 'meadow', x: 14, y: -14, radius: 2.5 },
  { biome: 'woodland', x: 15, y: 25, radius: 2.5 },
  { biome: 'wetland', x: 55, y: -14, radius: 2.5 },
  { biome: 'highlands', x: 55, y: 55, radius: 2.5 },
  { biome: 'riverbank', x: 52, y: 66, radius: 2.5 }, // clear of the river band + the reeds
  { biome: 'coast', x: 40, y: 106, radius: 2.5 }, // on the beach, clear of the sea + the marram
  { biome: 'moor', x: 80, y: 28, radius: 2.5 }, // on the open heather, clear of the grass tussocks
  { biome: 'pineforest', x: 0, y: 72, radius: 2.5 }, // in a forest clearing, clear of the bracken
  { biome: 'cave', x: 70, y: 84, radius: 2.5 }, // a dry cavern floor, clear of the pool + the stalagmites
  { biome: 'tidal', x: 68, y: 122, radius: 2.5 }, // on a dry marsh hummock, clear of the tidal pools
  { biome: 'alpine', x: 110, y: 30, radius: 2.5 }, // on the open scree, clear of the single boulder cluster
  { biome: 'estuary', x: 112, y: 112, radius: 2.5 }, // on the landward mud, clear of the seaward tidal sheets + the tussock
];

/** Closing the Field Supply steps the player OUT the door (−y), this far PAST the
 *  zone edge — so they land clear of the zone (no reopen-trap by position) and not
 *  flush against the hut. (§12 1b interaction.) */
export const SUPPLY_EXIT_MARGIN = 0.8;

/** Procedural zero-asset hut: a square of timber walls with a doorway gap in the
 *  front, under a pyramid roof. Built once per unlocked biome in rebuildDynamic. */
export const SUPPLY_RENDER = {
  /** Footprint (square side) + wall height/thickness, world units. */
  size: 1.7,
  wallHeight: 1.1,
  wallThickness: 0.16,
  /** Doorway gap width in the front (-y facing) wall. */
  doorWidth: 0.7,
  /** Pyramid roof height above the walls + its overhang past the walls. */
  roofHeight: 0.7,
  /** Cone base-radius = size × this factor (≈ half-diagonal of the square). */
  roofRadiusFactor: 0.78,
  roofOverhang: 0.2,
  wallColor: 0x8a6b44,
  roofColor: 0x5a3d22,
} as const;

// ===========================================================================
// Nets (durable catch gear — the "tool" in hand)
// ===========================================================================

/** Catch nets the player can OWN + equip (Nets & Gear arc). The Hand Net is the
 *  starter; the biome-specialized dip-net + throwing net (slice B1) are LATERAL — each
 *  answers its biome's catching CONDITION, NEVER a flat catch-rate multiplier (all stay
 *  catchMultiplier 1.0). The laterality KEYSTONE: every net's BASE `reach` is 2.6, so the
 *  proximity curve (the catch CHANCE at a given distance) is net-INDEPENDENT — no net has
 *  better odds. A biome net's edge is a CONDITION-extended GATE reach (`reachInWater` /
 *  `reachOpen`) that only widens WHICH animals are reachable in that situation, never the
 *  odds once reached. So the starter still catches everything everywhere (anti-lockout). */
export type ToolId = 'net' | 'dip-net' | 'throwing-net';

export interface ToolDef {
  id: ToolId;
  /** Player-facing net name (naturalist framing). */
  displayName: string;
  /** A short "what this net is for" line (P2/P5 — match your gear to the habitat). */
  flavor: string;
  /** Catch-chance factor — the NEUTRAL 1.0 identity for EVERY net (the advantage is
   *  LATERAL: reach/condition — never a flat >1 multiplier). */
  catchMultiplier: number;
  /** BASE reach, world units (slice B0) — the attempt gate AND the proximity-curve
   *  denominator. 2.6 for ALL nets (= CATCH.attemptRadius), so the catch CHANCE at a
   *  given distance is net-independent. */
  reach: number;
  /** Slice B1 — the GATE reach when the target is IN WATER (the dip-net's edge: reach
   *  across the pond to a fled frog). Omitted = no water advantage (falls back to `reach`).
   *  Affects ONLY the attempt gate, never the proximity/odds. */
  reachInWater?: number;
  /** Slice B1 — the GATE reach in an OPEN biome (the throwing net's edge: range on open
   *  ground where cover is sparse). Omitted = no open advantage (falls back to `reach`).
   *  Affects ONLY the attempt gate, never the proximity/odds. */
  reachOpen?: number;
}

export const TOOL_ORDER: readonly ToolId[] = ['net', 'dip-net', 'throwing-net'];

export const TOOLS: Record<ToolId, ToolDef> = {
  net: {
    id: 'net',
    displayName: 'Hand Net',
    flavor: 'A light sweep net — ideal up close, where grass and ferns let you sneak in.',
    catchMultiplier: 1.0,
    // EXACTLY the current attemptRadius — the keystone (pinned: net.reach === CATCH.attemptRadius).
    reach: 2.6,
  },
  'dip-net': {
    id: 'dip-net',
    displayName: 'Dip-net',
    flavor: 'A long-handled dip-net — reaches across pond margins to creatures that have fled to the water.',
    catchMultiplier: 1.0,
    reach: 2.6, // same odds as the hand net everywhere...
    reachInWater: 8, // ...but it can reach a frog fled to the pond's centre (~6.5 from shore).
  },
  'throwing-net': {
    id: 'throwing-net',
    displayName: 'Throwing Net',
    flavor: 'A weighted casting net — flings out across open ground where there is no cover to sneak behind.',
    catchMultiplier: 1.0,
    reach: 2.6, // same odds as the hand net everywhere...
    reachOpen: 7, // ...but it ranges out on the open tops, where you can't close on the birds.
  },
};

/** A biome is "open" — the throwing net's condition — when its FIXED cover (HIDING_SPOTS)
 *  is at/below this. The Highlands (2 spots, #53) is open; the others (3) are not. */
export const OPEN_BIOME_COVER_MAX = 2;

/** The net the player starts with (owned + equipped from the start). */
export const STARTER_TOOL: ToolId = 'net';

// ===========================================================================
// Bait
// ===========================================================================

/** Bait deltas — the diet-learning lure. Correct bait (matches a species' diet)
 *  calms it toward the catch ceiling AND lures it to APPROACH; wrong bait does
 *  nothing. Bait is a consumable with an in-memory count. */
export const BAIT_ORDER: readonly BaitId[] = ['seeds', 'greens', 'insects', 'fish', 'shellfish', 'meat'];

/** Baits that are RESEARCH-GATED (§4.1.5): they start at 0 (locked) and become buyable only
 *  once their unlocking research completes. The 3 original diets are always stocked. */
export const RESEARCH_GATED_BAITS: readonly BaitId[] = ['fish', 'shellfish', 'meat']; // §4.2 — shellfish gated; §savanna — meat gated; both NEVER required (anti-lockout)

/** Starting count for a bait: the 3 original diets start stocked; a research-gated bait
 *  (fish) starts at 0 — you don't begin with bait you can't use until you've studied it. */
export function startingBaitCount(id: BaitId): number {
  return RESEARCH_GATED_BAITS.includes(id) ? 0 : BAIT.startingCount;
}

/** The procedural diet-icon glyph a bait chip draws (CSS shapes, zero assets). */
export type BaitIconKind = 'seeds' | 'leaf' | 'insect' | 'fish' | 'shell' | 'meat';

/** Tray DISPLAY metadata per bait — a short label + which procedural icon to
 *  draw. Diet legibility (§5): the icon teaches "what this bait IS". */
export const BAIT_DISPLAY: Record<BaitId, { label: string; icon: BaitIconKind }> = {
  seeds: { label: 'Seeds', icon: 'seeds' },
  greens: { label: 'Greens', icon: 'leaf' },
  insects: { label: 'Insects', icon: 'insect' },
  fish: { label: 'Fish', icon: 'fish' },
  shellfish: { label: 'Shellfish', icon: 'shell' }, // §4.2 — the 5th diet (the oystercatcher's cockles/mussels)
  meat: { label: 'Meat', icon: 'meat' }, // §savanna — the 6th diet (the lion's real prey; honest for an apex predator)
};

export const BAIT = {
  /** Starting count per bait type (in-memory; no persistence until PR #7). */
  startingCount: 5,
  /** Calm multiplier when the CORRECT bait is active on the target (toward the
   *  ~4x ceiling the design calls for). Wrong/none = 1.0 (no effect). */
  correctCalm: 3.5,
  /** Seconds a deployed bait stays active. */
  activeWindowSec: 6,
  /** Matching-diet animals within this radius of the bait APPROACH it (instead
   *  of fleeing), world units. */
  lureRadius: 8,
  /** Approach speed while lured, world units/sec. */
  approachSpeed: 2.0,
  /** Bait is a CONSUMED, SCARCE resource (§12): 1 is spent on every deploy, and the
   *  ONLY source is the Field Supply shop — catching no longer refills it. It can
   *  run out; easy animals stay catchable bait-less (the anti-lockout valve). */
  maxCount: 9,
  /** Seconds the on-screen bait notice ("Out of …" / "Wrong bait") lingers. */
  noticeSec: 1.4,
} as const;

/** Where to buy more bait. Only the Field Supply hut sells it, so an empty bait says so, with the way in the words
 *  of `TARGET_CHIP.ways`. The notice is one line on a phone: keep it at most 45 characters for every way. */
export const BAIT_HELP = {
  notice: (bait: BaitId, way: number): string => `Out of ${bait}. Bait hut: ${TARGET_CHIP.ways[way]}.`,
  panel: (land: string, way: number): string =>
    `Buy more at the Field Supply, the wooden hut in the ${land}. Go ${TARGET_CHIP.ways[way]}.`,
  /** Longest notice text allowed, in characters. */
  noticeMaxChars: 45,
} as const;

// ===========================================================================
// Catch
// ===========================================================================

/** The catch system — the core verb. Multi-shake resolution computed as DATA;
 *  the renderer plays it back, so feel is driven by the math, never faked. */
export const CATCH = {
  /** Max distance from an animal to attempt a catch, world units. PR #5.1 feel:
   *  eased 2.2 -> 2.6 so getting "in range" is comfortable (the proximity
   *  penalty at the new edge still rewards closing the distance). */
  attemptRadius: 2.6,
  /** Proximity multiplier: point-blank (dist 0) -> proximityMax; at attemptRadius
   *  -> proximityMin. Closer = better odds. Linear between. */
  proximityMax: 1.3,
  proximityMin: 0.7,
  /** Penalty applied to a FLEEING (spooked) animal — harder to catch. */
  fleePenalty: 0.5,
  /** PATIENCE: while the player keeps still or sneaks beside a calm animal it settles, and the odds rise to this factor
   *  over `settleSec`. Running or a bolt starts it again. This is what lets skill, not luck, decide a catch. */
  settledFactor: 2,
  settleSec: 1.8,
  /** Biome match: full odds in the species' home biome, a penalty out of it.
   *  (Animals only roam their home biome today, but the factor is in place for
   *  when they don't.) */
  biomeMatchBonus: 1.0,
  biomeMismatchPenalty: 0.6,
  /** Number of shakes by tier (index = tier - 1). Rarer = more shakes = more
   *  tension. The per-shake check is chance^(1/shakes), so the overall odds
   *  equal the computed chance regardless of shake count. */
  shakesByTier: [3, 3, 4, 4, 5],
  /** Seconds each shake beat plays (the hit-stop window where feedback lands). */
  shakeBeatSec: 0.45,
  /** Settle (caught) / break-out (escape) beat after the last shake, seconds. */
  resolveBeatSec: 0.6,
  /** RARE critical catch: a small chance to collapse the whole attempt to a
   *  SINGLE check at the much better chance^(1/critRoot) odds — an instant,
   *  satisfying catch. */
  critChance: 0.05,
  /** Root used for the critical single check (4 = fourth-root odds). */
  critRoot: 4,
  /** Per-shake squash intensity for the render playback (0..1). PR #5.1: 0.4 ->
   *  0.55 so each shake reads clearly at arm's length on a phone. */
  squashIntensity: 0.55,
  /** Width expansion ratio relative to the height squash (volume-preserving feel). */
  squashWidthRatio: 0.5,
} as const;

/**
 * Catch FEEDBACK rendering (PR #5.1 — discoverability + legibility). These are
 * render-only; they NEVER touch the resolved odds. The animation still reads the
 * ShakeOutcome[] data — these just make it visible.
 */
export const CATCH_FX = {
  /** Target ring under the catchable animal — inner/outer radius (world units)
   *  and a small +y lift so it sits on the ground without z-fighting. */
  ringInner: 0.5,
  ringOuter: 0.72,
  ringY: 0.03,
  /** Gentle ring pulse so "this is your target" reads as alive. */
  ringPulseAmp: 0.12,
  ringPulseHz: 2.5,
  /** ESCAPE break-out: the target pops to this scale on the resolve beat so a
   *  failed catch reads as "it lunged free", not "nothing happened". */
  escapePop: 1.45,
  /** The ring under the target fills as the animal settles: a dark full ring, and this many steps of bright ring on it. */
  ringSegments: 48,
  /** The "!" over an animal that has noticed the player: size (world units), and how far it floats over the back. */
  noticeSize: 0.42,
  /** The parts of the "!", as shares of its size: the stroke's radius at the top and at the foot, how high the stroke
   *  stands over the dot, and the dot's radius. */
  noticeStrokeTop: 0.2,
  noticeStrokeFoot: 0.1,
  noticeStrokeLift: 0.85,
  noticeDot: 0.17,
  noticeSides: 6,
  /** The dark rim around the "!", as a scale, so that it can be read on snow and on sand. */
  noticeRim: 1.35,
  noticeLift: 0.75,
  /** How the player shows a sneak: lower and leaning forward, eased at this rate per second. */
  crouchScaleY: 0.84,
  crouchLeanRad: 0.2,
  crouchRate: 10,
  /** On-screen result flash ("Got it!" / "It got away!") duration, seconds. */
  resultFlashSec: 1.2,
  /** Active-bait ground marker — radius (world units) + a small +y lift. */
  baitMarkerRadius: 0.55,
  baitMarkerY: 0.04,
} as const;

/** The net that comes down over the animal during a try, and the sparks of a catch. Render only. */
export const CATCH_NET = {
  rimColor: 0xffb347,
  meshColor: 0xfff1cf,
  handleColor: 0x8a5a2b,
  rimTube: 0.05,
  /** The bag over the rim, as a share of the rim's radius, and the threads that make it. */
  bagHeight: 1.1,
  threads: 10,
  rings: 3,
  handleLength: 1.5,
  handleRadius: 0.035,
  handleTiltRad: 0.5,
  /** The rim reaches this far past the animal's shadow, and is never smaller than `minRadius`. */
  margin: 1.35,
  minRadius: 0.55,
  /** It falls from this height, and lands after this share of the first beat. */
  dropHeight: 2.2,
  dropShare: 0.45,
  /** How far it rocks while the animal struggles, radians. */
  rockRad: 0.16,
  /** On a miss the net tips over this far, and rises this high, as the animal breaks out. */
  tipRad: 1.5,
  tipLift: 0.9,
  sparks: 14,
  sparkColor: 0xffe27a,
  sparkSize: 0.085,
  sparkReach: 1.5,
  sparkHeight: 1.3,
  /** Every second spark flies less far and most rise less high, as shares, so that the burst looks loose. */
  sparkShortReach: 0.6,
  sparkLowHeight: 0.65,
} as const;

/** Vibration on a phone that has it, milliseconds on (and off, on). A catch feels different from a miss. */
export const HAPTICS = { shake: [12], caught: [25, 45, 60], escaped: [70] } as const;

/** How long a text stays up so that it can be read during play: a moment to notice it, and then a time for each word. */
export const READING = { noticeSec: 2, wordSec: 0.25 } as const;

/** Keyboard scroll steps in pixels for arrows and as a fraction of the visible list for page keys. */
export const PANEL_SCROLL = { lineStep: 60, pageFrac: 0.9 } as const;

/** The card for an animal that is new in the journal. */
export const FIND_CARD = { fadeSec: 0.5 } as const;

/** Synth voice frequencies/feel for the catch beats (Web Audio, no files). */
export const AUDIO = {
  /** Base pitch of a shake blip, Hz; each shake index steps it up by stepHz. */
  shakeBaseHz: 440,
  shakeStepHz: 70,
  /** Pitch ratio applied to a FAILED shake blip (duller than a pass). */
  shakeFailPitchRatio: 0.8,
  /** Shake blip duration, seconds. */
  blipDuration: 0.09,
  /** Shake blip gain (volume). */
  blipGain: 0.12,
  /** Catch flourish root pitch, Hz. */
  catchHz: 660,
  /** Catch flourish first-note duration, seconds. */
  catchDuration: 0.12,
  /** Catch flourish first-note gain. */
  catchGain: 0.16,
  /** Second note harmonic ratio (relative to catchHz). */
  catchHarmonicRatio: 1.5,
  /** Second note duration, seconds. */
  catchHarmonicDuration: 0.18,
  /** Second note gain. */
  catchHarmonicGain: 0.14,
  /** Second note delay after the first, seconds. */
  catchHarmonicDelay: 0.1,
  /** Escape tone start pitch, Hz (it glides down from here). */
  escapeHz: 300,
  /** Escape glide end pitch ratio (relative to escapeHz). */
  escapeGlideRatio: 0.6,
  /** Escape glide duration, seconds. */
  escapeDuration: 0.22,
  /** Escape glide gain. */
  escapeGain: 0.14,
  /** Bait-deploy confirmation blip — a soft mid tone. */
  baitHz: 520,
  baitDuration: 0.1,
  baitGain: 0.1,
  /** "Denied" blip — a low buzz when a deploy fails (out of bait). */
  denyHz: 150,
  denyDuration: 0.14,
  denyGain: 0.1,
  /** Mission-complete chime (two rising notes). */
  missionHz: 587,
  missionDuration: 0.13,
  missionGain: 0.13,
  /** Second note pitch ratio — a perfect fifth above missionHz. */
  missionHarmonicRatio: 1.5,
  /** Biome-unlock fanfare (three rising notes — the spine's payoff). */
  unlockHz: 523,
  unlockGain: 0.16,
  /** Second note pitch ratio (major third above unlockHz). */
  unlockNote2Ratio: 1.25,
  /** Third note pitch ratio (perfect fifth above unlockHz). */
  unlockNote3Ratio: 1.5,
  /** Third note sustains longer by this factor (the payoff lingers). */
  unlockNote3DurScale: 1.6,

  // --- Atmosphere: the audio MASTER bus + mute (§4.3) --------------------------------
  // A1b stripped the synthesized ambient (it sounded like static) — the wind/voice synthesis
  // params went with it. What stays is the master bus + mute (used by AudioEngine for SFX +
  // the future recorded-loop ambient). A future sample-based slice adds its own loop params.
  /** Master-bus level when un-muted (0..1). All sound routes through it; mute -> 0. */
  masterGain: 0.9,
  /** Mute/unmute ramp, seconds — short so it feels instant but never clicks. */
  muteRampSec: 0.06,
} as const;

/** On-screen banner timing for boundary events (mission complete / biome unlock).
 *  Reuses the existing fade-notice pattern (cf. BAIT.noticeSec, CATCH_FX
 *  resultFlashSec); the banner is main-owned (these are boundary events). */
export const BANNER = {
  /** A routine "Mission complete" toast stays up this long, seconds. A hint is longer: it gets its reading time. */
  missionSec: 2.6,
  /** The biome-unlock banner lingers longer — it MUST be felt. */
  unlockSec: 3.8,
  /** Tail fade-out window at the end of a banner, seconds. */
  fadeSec: 0.45,
} as const;

/** Player movement feel — a snappy velocity ramp (no instant snap, no float). */
export const TUNING = {
  /** Top movement speed, world units per second. */
  maxSpeed: 6,
  /** Acceleration toward target velocity, world units/sec^2. */
  accel: 120,
  /** Deceleration toward rest when input releases, world units/sec^2. Slightly
   *  below accel for a stop that feels solid, not jittery. */
  friction: 110,
  /** Camera follow rate, per second (exponential smoothing). Higher = tighter
   *  to the player; lower = floatier. */
  camLerp: 10,
  /** Camera dead-zone radius, world units. The player can drift this far from
   *  screen centre before the camera starts following — so the marker has its
   *  own on-screen motion ("I'm moving") instead of being pinned dead-centre
   *  with the world sliding under it. 0 = classic locked-centre follow. */
  deadZone: 2,
  /** Extra room past catch reach for the animal's body and ring, in world units. */
  deadZoneEdgeMargin: 0.6,
} as const;

/**
 * The ISOMETRIC camera. Ported from the rogue-descent setup (do not reinvent):
 * the camera views its focus from an offset with EQUAL horizontal components
 * (offsetX = offsetZ) plus a height component, so it looks down the body
 * diagonal — the floor renders as a 45° DIAMOND and boxes show three faces (top
 * + two sides). Pitch = atan2(offsetY, √(offsetX²+offsetZ²)) = atan2(20, 20√2)
 * ≈ 35.26° (classic iso). NEVER zero offsetX/offsetZ — that collapses the yaw to
 * a flat top-down view and loses the 3D height read.
 */
export const CAMERA = {
  /** Half-height of the orthographic frustum, world units. Smaller than the
   *  world so the follow actually scrolls — the world edges move past the player. */
  viewSize: 8,
  /** Horizontal offset along world x. Equal to offsetZ => 45° camera yaw. */
  offsetX: 20,
  /** Height above the ground plane (sets the pitch together with offsetX/offsetZ). */
  offsetY: 20,
  /** Horizontal offset along world z. Equal to offsetX => 45° camera yaw. */
  offsetZ: 20,
  near: 0.1,
  far: 200,
  /**
   * Vertical FRAMING bias, as a fraction of viewSize. Shifts the orthographic
   * frustum window up so the focus (player) sits below screen centre — leaving
   * headroom above and pushing the empty foreground ground down behind the
   * bottom touch controls. A pure 2D pan of the image: it does NOT change the
   * camera's view direction or the iso ANGLE. Tune by eye on a portrait phone.
   */
  frameBiasY: 0.18,
} as const;

/**
 * The camera YAW about the world-up axis, radians — atan2(offsetX, offsetZ).
 * With the iso camera (offsetX = offsetZ) this is exactly 45°. The PURE game
 * layer rotates raw screen input by -ISO_YAW so that pressing "up" moves the
 * player straight up the screen even though that is a world diagonal — keeping
 * keyboard and touch in lockstep (both feed the same intent through the same
 * rotation).
 */
export const ISO_YAW = Math.atan2(CAMERA.offsetX, CAMERA.offsetZ);

/** On-screen touch joystick. */
export const TOUCH = {
  /** Drag distance (px) for full stick deflection (= max move axis). */
  stickRange: 60,
  /** The stick has two gears, as fractions of its range. Up to `rest` the thumb only rests; from there to `sneakEdge`
   *  the player sneaks at one steady pace; past it the pace rises and reaches a run at `runAt`. The inner ring drawn on
   *  the stick marks `sneakEdge`. */
  rest: 0.12,
  sneakEdge: 0.5,
  runAt: 0.8,
} as const;

/** The pace of a sneak, as a fraction of the top speed: the light half of the stick, or Shift held with the move keys.
 *  It stays below STEALTH.sneakSpeedFrac, so moving at this pace always counts as sneaking. */
export const SNEAK_PACE = 0.42;

/** Key (directional) light position, derived from the camera offset so the
 *  marker's top/sides read against the ground. */
export const KEY_LIGHT_POS = {
  x: CAMERA.offsetZ * 0.4,
  y: CAMERA.offsetY * 1.5,
  z: CAMERA.offsetZ * 0.6,
} as const;

/**
 * Lighting for the low-poly look. A flat-shaded model needs a clear KEY light to
 * show its facets and a HEMISPHERE light (sky over ground) for soft fill — so a
 * fox reads as faceted 3D, not a flat blob. Ambient is kept modest (a high
 * ambient washes facets out).
 */
export const LIGHTING = {
  /** Flat base fill so shadowed sides aren't pure black. */
  ambient: 0.45,
  /** Directional key light intensity (position = KEY_LIGHT_POS). */
  keyIntensity: 0.9,
  /** Hemisphere fill — warm sky over the meadow-green ground. */
  hemiSky: 0xcfe4ff,
  hemiGround: 0x35502f,
  hemiIntensity: 0.5,
} as const;

// ===========================================================================
// Procedural models (render-only — primitives, zero assets)
// ===========================================================================

/** Which procedural shape a species is built from. */
export type ModelKind =
  | 'mouse'
  | 'rabbit'
  | 'bird'
  | 'hedgehog'
  | 'squirrel'
  | 'frog'
  | 'giraffe'
  | 'elephant'
  | 'bat'
  | 'eel';

/** Low-poly segment count for spheres/cones/cylinders (kept low for facets). */
export const MODEL_SEGMENTS = 8;

/**
 * §HUD catch-target (i) — the THUMBNAIL render (render-to-texture). Each procedural species model is
 * rendered ONCE (lazily) into a small target → a cached dataURL the HUD shows as an `<img>` background.
 * No per-frame cost. An iso-ish framing + a dedicated light read the low-poly model at HUD size.
 */
export const THUMBNAIL = {
  size: 128, // the render-target + canvas resolution (square px)
  background: 0x3a4234, // P3: a touch lighter behind the portrait (was 0x2a2f26 — too dim with the sRGB readback)
  margin: 1.18, // × the model's bounding radius — frames it with a little breathing room
  light: { ambient: 0.72, key: 1.2, keyPos: { x: 2, y: 4, z: 3 } }, // P3: a touch more key+fill so the portrait reads cleanly
} as const;

/**
 * §HUD catch-target (ii) — the play-screen TARGET CHIP. ⚠️ Display-only. `nearRadius` = how close the
 * tracked species must be (world units) for the chip to PULSE ("oh, there it is") — a gentle nudge, not
 * an alarm. A simple distance scan over the bounded animal pool drives it (no per-frame alloc).
 */
export const TARGET_CHIP = {
  nearRadius: 9, // world units — roughly "on screen near you" at the iso framing
  /** The third chip line's time label per DayPhase ("Woodland · out at night"). */
  when: {
    dawn: 'out at dawn',
    day: 'out by day',
    dusk: 'out at dusk',
    night: 'out at night',
  },
  /** Joins the land and the time on the third chip line. */
  separator: ' · ',
  /** The chip's name for a mission any animal counts for (a land or a time-of-day mission). */
  anyAnimal: 'Any animal',
  /** The chip's name when no mission is set and an animal is missing from the journal (never the animal's name). */
  newAnimal: 'New animal',
  /** Follows the count on that chip ("1/3 recorded"). */
  recorded: 'recorded',
  /** The eight ways the arrow can point, clockwise from up (the order of `screenWay`). Spoken in the chip's label. */
  ways: ['up', 'up and right', 'right', 'down and right', 'down', 'down and left', 'left', 'up and left'],
  /** The arrow aims this far (world units) in from either end of the border it leads to, so a corner is not the aim. */
  wayEdgeInset: 2,
  /** ...and this far past the border, so the arrow still has a direction when the player stands on it. */
  wayPast: 2,
} as const;

/**
 * The PLAYER figure — an upright human-ish silhouette (legs + torso + head +
 * arms), built foot-origin (lowest point at y = 0) and facing +z. Dimensions in
 * world units; clearly taller + bipedal so it never reads as an animal.
 *
 * §character — the CONSERVATIONIST EXPLORER look: earthy field clothes (khaki/olive/
 * tan, replacing the old flat amber) + the field KIT (a wide-brim hat + a backpack),
 * the procedural zero-asset signifiers of a naturalist. ⚠️ The PROPORTIONS are
 * UNCHANGED (the kit does the explorer read via silhouette) — so the tuned CJ1/CJ3/CJ3b
 * walk stays byte-identical (legHeight is the one walk-coupled dim; it does NOT move).
 */
export const PLAYER_MODEL = {
  /** Torso (field shirt/jacket) — a warm khaki (playtest #2: nudged warmer/browner so the torso reads
   *  against the green meadow instead of blending into it). The body material. */
  shirt: 0x877247,
  /** Head (skin) — a neutral tan; abstract, no facial features (wrong for the low-poly read). */
  skin: 0xc8a06e,
  /** Legs (field trousers) — tan-stone. */
  trousers: 0x9a8a66,
  /** Boots / strap accent (kept the earthy brown). */
  accent: 0x6b4a24,
  legHeight: 0.34,
  legRadius: 0.075,
  legSpread: 0.12,
  bodyHeight: 0.46,
  bodyRadiusTop: 0.12,
  bodyRadiusBottom: 0.17,
  headRadius: 0.17,
  /** How far the head centre sits above the shoulder line, × headRadius. ⚠️ Walk-SAFE (the head never
   *  feeds walkCycle — only legHeight does). Playtest #1: 0.8 sank the head INTO the shoulders (no neck,
   *  it merged with the torso and read badly under the hat); 1.0 seats the head ball cleanly on the
   *  shoulders (its base at the torso top) so it reads as a head wearing a hat. */
  headSeatR: 1.0,
  armLength: 0.4,
  armRadius: 0.05,
  /**
   * §character — the field KIT (zero-asset procedural prims). ⚠️ Each piece PARENTS TO THE ROOT
   * GROUP `g` (exactly like the head/torso meshes), so it rides the CJ1 bob/lean/squash as ONE with
   * the body and CANNOT mis-swing (it is never on a limb pivot). Render-only; built once.
   */
  kit: {
    /** The wide-brim field/bush hat — a brim disc + a rounded DOME crown, seated HIGH on the head so the
     *  face shows BELOW the brim (a person in a hat, not a mushroom). ⚠️ Tuned on device: playtest #1
     *  narrowed + raised the umbrella brim; playtest #2 DARKENED the hat (it was too close to the skin
     *  tone — they blended into a brown blob) and DOMED the crown (a rounded bush-hat, not a flat bucket). */
    hatColor: 0x6f5f3a, // a dark olive-khaki — distinct from the light skin + pops against the green ground
    brimRadiusR: 1.45, // × headRadius — wider than the head (the brim read) but NOT an umbrella over the body
    brimThickness: 0.035,
    brimRaiseR: 0.78, // × headRadius above the head centre — the brim rides HIGH on the crown so the face shows below
    crownRadiusR: 0.92, // × headRadius — the dome radius (meets the head just inside the brim)
    crownDomeFlatten: 0.82, // y-scale on the crown sphere — a LOW rounded dome (a bush-hat crown, not a ball)
    /** A hat BAND wrapping the crown base (the classic bush-hat detail; playtest #3 touch-up). */
    bandColor: 0xa8895a, // warm tan — a focal accent against the dark hat
    bandRadiusR: 0.96, // × headRadius — proud of the dome so the ring reads
    bandThickness: 0.04,
    bandRaiseR: 0.14, // × headRadius above the brim — at the crown base
    /** The backpack — a rounded box on the upper back (−z, behind the torso). */
    packColor: 0x5c4a2e, // canvas brown / dark khaki
    packWidth: 0.22,
    packHeight: 0.28,
    packDepth: 0.14,
    packRaiseR: 0.78, // × bodyHeight above legHeight — raised so the pack PEEKS above the shoulders (playtest #3)
    /** Two shoulder straps over the front (+z) — thin cylinders that tie the pack on. */
    strapColor: 0x4a3a22,
    strapRadius: 0.022,
    strapLength: 0.26,
    strapSpread: 0.07, // ± x from the centreline
  },
} as const;

/**
 * Character Juice CJ1 — the procedural player WALK CYCLE (a sliding capsule becomes a
 * character that WALKS). Pure VISUAL transforms on the player Group, derived from
 * velocity — zero-asset. Each effect is a SEPARATE conservative knob ("feel it, don't
 * see it" — err SUBTLE; SQUASH is the rubbery-risk, dialled low). Cosmetic only — the
 * logical position/movement/catch are unchanged; the visual transforms AROUND them.
 */
export const CHARACTER_JUICE = {
  /** Radians of walk cycle per WORLD-UNIT walked (the stride cadence; distance-driven, so
   *  the bob tracks pace and stops dead when not moving). The bob uses cos(2·phase), so the
   *  vertical frequency is speed·strideRate/π Hz. ⚠️ FIXED (#101): was 9.0, which at the real
   *  maxSpeed (6) gave ~17 Hz — a violent VIBRATION, not a footfall. 1.5 → ~2.9 Hz at top speed
   *  (the natural-walk band). A feel value — dial on device. */
  strideRate: 1.5,
  /** Speed (u/s) at/above which the walk is "full" — the lean cap + the idle↔walk crossfade
   *  reference. ⚠️ FIXED (#101): now = the REAL maxSpeed (was a stale 2.2 while maxSpeed is 6 —
   *  so the bob/lean/blend ramp now share ONE speed scale; the gait reaches "full" exactly at top
   *  speed, in sync, instead of slamming to full at 2.2). DRY-bound so it can never drift again. */
  walkSpeedRef: TUNING.maxSpeed,
  /** BOB — a small vertical rise/fall per footfall (two dips per cycle). */
  bobAmplitude: 0.045, // world units (~4% of the ~1.1u character height)
  /** SQUASH & STRETCH — VOLUME-PRESERVING (scaleY then scaleXZ = 1/√scaleY). VERY subtle
   *  default: this is the element that reads "rubbery" if overdone — err LOW, tune up on feel. */
  squashAmplitude: 0.05,
  /** LEAN — a slight forward pitch into movement, eased toward speed·maxRad and springing
   *  back to upright when stopped. */
  leanMaxRad: 0.12, // ~7° at full speed
  leanSpringRate: 9.0, // how fast the lean eases toward its target (1/s)
  /** IDLE — a slow breathing bob at rest (alive, not frozen), crossfaded out as you walk. */
  idleAmplitude: 0.018, // world units
  idleFreqHz: 0.4, // a breath ~every 2.5 s
  /** CJ3 — LEG hip-swing amplitude, radians. Each leg rotates ±this at the hip on the walk phase
   *  (in opposition), crossfading in with speed. ~0.3 rad (~17°) is a gentle stride; a high-kick
   *  (≳0.6) is the jank to avoid. The foot's fore/aft travel ≈ legHeight·sin(A). Dial on device. */
  legSwingAmplitude: 0.3,
  /** CJ3b — ARM shoulder-swing amplitude, radians. SUBTLER than the legs (~0.15 vs 0.3) — a gentle
   *  counter-balance, not a march. The renderer swings each arm CONTRALATERALLY (opposite its
   *  same-side leg) on the SAME phase. Dial on device; flip the sign if it reads same-side. */
  armSwingAmplitude: 0.15,
} as const;

/**
 * CJ2 — the ANIMAL gait profiles (one per GaitKind). The renderer plays the procedural
 * gait for each animal from its `gait` tag (SWIM overrides when inWater). Same pure
 * bob/squash/lean math as the player (CHARACTER_JUICE is the 'walk' player profile),
 * with per-archetype CONSERVATIVE magnitudes — err SUBTLE (the HOP is the rubbery-risk).
 * Amplitudes are absolute world units, tuned for the ~0.45u animals. Each effect a knob.
 *
 * ⚠️ strideRate FIXED (#101): the same too-high-rate bug as CJ1. The bob is speed·strideRate/π Hz
 * (walk/bird; hop/swim are once-per-cycle, /2π). At wanderSpeed (1.2) the OLD walk (11) buzzed at
 * ~4.2 Hz and bird (14) at ~5.4 Hz (worse when fleeing). Now walk 5 / bird 6 → ~1.9 / ~2.3 Hz at
 * wander — the natural band, in step with the player. hop (7) + swim (6) are once-per-cycle and were
 * already gentle (~1.3 / ~1.2 Hz), left as-is. Feel values — dial on device.
 */
export const GAIT_PROFILES: Record<GaitKind, {
  kind: GaitKind;
  strideRate: number;
  walkSpeedRef: number;
  bobAmplitude: number;
  squashAmplitude: number;
  leanMaxRad: number;
  leanSpringRate: number;
  idleAmplitude: number;
  idleFreqHz: number;
  fleeStrideMult: number;
  fleeBobMult: number;
  legSwingAmplitude: number; // CJ3 — 0 for animals (player-only leg articulation)
  armSwingAmplitude: number; // CJ3b — 0 for animals (player-only arm swing)
}> = {
  /** WALK / scuttle — a low, quick, steady bob (hedgehog, mouse, badger, roe deer…). */
  walk: {
    kind: 'walk', strideRate: 5, walkSpeedRef: 1.4, bobAmplitude: 0.022, squashAmplitude: 0.05,
    leanMaxRad: 0.08, leanSpringRate: 9, idleAmplitude: 0.01, idleFreqHz: 0.5, fleeStrideMult: 1.4, fleeBobMult: 1.4,
    legSwingAmplitude: 0, armSwingAmplitude: 0, // CJ3/CJ3b PLAYER-only — no animal limb articulation (CJ2 byte-identical)
  },
  /** HOP — an arc'd bound with a pause between hops; squash on land, stretch at apex
   *  (rabbit, hare, frog, red squirrel). ⚠️ the biggest motion — keep it a GENTLE arc. */
  hop: {
    kind: 'hop', strideRate: 7, walkSpeedRef: 1.4, bobAmplitude: 0.06, squashAmplitude: 0.1,
    leanMaxRad: 0.05, leanSpringRate: 10, idleAmplitude: 0.009, idleFreqHz: 0.5, fleeStrideMult: 1.4, fleeBobMult: 1.25,
    legSwingAmplitude: 0, armSwingAmplitude: 0,
  },
  /** BIRD — mostly still with a small, quick alert bob; quick darts on the move
   *  (kingfisher, wagtail, robin…). Minimal squash. */
  bird: {
    kind: 'bird', strideRate: 6, walkSpeedRef: 1.4, bobAmplitude: 0.016, squashAmplitude: 0.02,
    leanMaxRad: 0.05, leanSpringRate: 12, idleAmplitude: 0.007, idleFreqHz: 1.6, fleeStrideMult: 1.6, fleeBobMult: 1.4,
    legSwingAmplitude: 0, armSwingAmplitude: 0,
  },
  /** SWIM — a smooth, low glide (no real vertical bob, no squash) when an animal is in
   *  water (otter, water vole, mallard…). A runtime override of the land gait. */
  swim: {
    kind: 'swim', strideRate: 6, walkSpeedRef: 1.0, bobAmplitude: 0.01, squashAmplitude: 0,
    leanMaxRad: 0.05, leanSpringRate: 8, idleAmplitude: 0.006, idleFreqHz: 0.4, fleeStrideMult: 1.3, fleeBobMult: 1.2,
    legSwingAmplitude: 0, armSwingAmplitude: 0,
  },
};

/**
 * Shared quadruped proportions, as RATIOS of a species' `size`, so every animal
 * scales from one base and only its distinguishing features differ. The body is
 * a capsule lying along z (head at +z front, tail at -z back).
 */
export const ANIMAL_MODEL_BASE = {
  bodyLengthR: 1.6,
  bodyRadiusR: 0.55,
  legHeightR: 0.42,
  legRadiusR: 0.13,
  legInsetR: 0.45,
  headRadiusR: 0.5,
  headForwardR: 0.85,
  snoutLengthR: 0.5,
  snoutRadiusR: 0.22,
  // --- 'bird' kind proportions, relative to the shared animal base. ---
  birdBodyRadiusR: 1.15,
  birdBodyStretchY: 1.1,
  birdBodyStretchZ: 1.25,
  birdLegHeightR: 0.7,
  birdLegRadiusR: 0.8,
  birdLegSpreadR: 0.4, // × body radius
  birdHeadRadiusR: 0.85,
  birdHeadLiftR: 0.7, // × body radius
  birdHeadForwardR: 0.55, // × body radius
  birdBeakRadiusR: 0.7,
  birdBeakLengthR: 0.4, // × size
  birdCrestHeightR: 0.6, // × size
  birdCrestRadiusR: 0.3, // × head radius
  birdCrestPitchRad: -0.5,
  birdNeckReachR: 0.45, // × the neck's rise — how far forward the neck carries the head
  birdNeckRadiusR: 0.55, // × head radius — the neck's thickness
  birdTailWidthR: 0.9, // × body radius
  birdTailThickR: 0.2, // × body radius
  birdTailLiftR: 0.1, // × body radius — the tail rides a little above the body centre
  birdTailInsetR: 0.25, // fraction of the level box tail inset into the body
  birdTailRootReachR: 0.68, // × body half length — tapered tail root follows the upper back
  birdTailRootLiftR: 0.65, // × body radius
  birdTailTipWidthR: 0.55, // fraction of the tapered tail's width at its root
  birdTailRadiusR: 0.3, // × size — default half width at the root of a conical tail
  birdTailFlatR: 0.2, // conical tail thickness as a fraction of its width
  birdWingSideR: 0.85, // × body radius — each folded wing's sideways offset from the midline
  birdWingThickR: 0.25, // × body radius — the wing's half width
  birdWingDepthR: 0.5, // × body radius — the wing's half height
  birdWingLiftR: 0.1, // × body radius — wings ride a little above the body centre
  birdWingShoulderR: 0.5, // × body radius — the wing's front edge, ahead of the body centre
  // --- 'bat' kind (Cave) — ratios of `size`, or of the bat's body radius where noted. ---
  batBodyRadiusR: 0.4,
  batBodyStretchZ: 1.3, // the furry body is stretched along z
  batHeadRadiusR: 0.3,
  batHeadRiseR: 0.35, // × body radius — how far the head sits above the body centre
  batHeadForwardR: 0.85, // × the body's half length — head centre z
  batEarSeatR: 0.5, // × head radius — the ear base sits this far above the head centre
  batEarSplayR: 0.6, // × head radius — each ear's sideways offset from the midline
  batWingChordR: 0.7, // front-to-back depth of an outspread wing membrane
  batWingThickR: 0.04,
  batWingRootR: 0.6, // × body radius — the wing root, tucked inside the body
  batWingLiftR: 0.2, // × body radius — wings ride a little above the body centre
  batFoldedWingRadiusR: 1.05, // × body radius — the folded wing's ellipsoid
  batFoldedWingScaleX: 0.3,
  batFoldedWingScaleY: 0.9,
  batFoldedWingScaleZ: 1.4,
  batFoldedWingSeatR: 0.75, // × body radius — how far out from the midline each folded wing sits
  batNoseLeafThickR: 0.03,
  batNoseLeafForwardR: 0.9, // × head radius — nose-leaf z, from the head centre
  // --- 'eel' kind (Cave) ---
  eelLengthR: 3.5,
  eelBodyRadiusR: 0.2,
  eelSegments: 5,
  eelTaper: 0.7, // fraction of the body radius lost by the tail tip
  eelHeadRadiusR: 1.05, // × body radius
  eelHeadStretchZ: 1.3,
  eelBellyHeightR: 0.3, // × segment radius
  eelBellyWidthR: 1.2, // × segment radius
} as const;

/** Per-species model config: the shape KIND plus its distinguishing feature
 *  dimensions (ratios of `size`) and accent colours. The body colour is the
 *  species' own `color` from the SPECIES table. */
export const SPECIES_MODEL: Record<
  SpeciesId,
  {
    kind: ModelKind;
    accent: number;
    earHeightR?: number;
    earRadiusR?: number;
    tailLengthR?: number;
    /** Tail radius × size. On birds, sets the half width at the root. */
    tailRadiusR?: number;
    /** Bird: the pitch of the tail in radians. 0 points straight back, above 0 cocks it up, below 0
     *  lets it droop. Read only when `tailLengthR` is set (a bird with no tail draws none). */
    tailCockRad?: number;
    /** Quadruped: body length × size. When set it replaces ANIMAL_MODEL_BASE.bodyLengthR. */
    bodyLengthR?: number;
    /** Quadruped: leg height × size. When set it replaces ANIMAL_MODEL_BASE.legHeightR. */
    legHeightR?: number;
    beakLengthR?: number;
    /** Bird: how far the beak tips down from straight ahead, in radians (default 0). */
    beakDroopRad?: number;
    /** Bird: crest height × size. 0 draws no crest; unset draws the default plume. */
    crestHeightR?: number;
    spikeCount?: number;
    spikeLengthR?: number;
    /** Frog: eye-bump radius as a fraction of body size. */
    eyeRadiusR?: number;
    /** Bat: wing tip to wing tip, × size. */
    wingSpanR?: number;
    /** Bat: wings wrapped round the body instead of spread. */
    wingsFolded?: boolean;
    /** Bat: radius of the round nose-leaf disc on the face, × size. */
    noseLeafR?: number;
    /** Bird: a neck between body and head — the head rises by this, × size, and moves forward a little. */
    neckLengthR?: number;
    /** Bird: two folded wings along the flanks, this long × size, whose tips reach back past the body. */
    wingLengthR?: number;
    /** Bird: a multiplier on the stub-leg height (default 1) — below 1 sits the bird low. */
    birdLegR?: number;
  }
> = {
  // Tiny, round, small ears, long thin tail, pointed snout.
  fieldmouse: {
    kind: 'mouse',
    accent: 0xf2c6b6,
    earHeightR: 0.3,
    earRadiusR: 0.26,
    tailLengthR: 1.8,
    tailRadiusR: 0.05,
  },
  // Round body, tall upright ears, little round tail.
  rabbit: {
    kind: 'rabbit',
    accent: 0xfff2e6,
    earHeightR: 1.5,
    earRadiusR: 0.14,
    tailRadiusR: 0.24,
  },
  // Plump little BIRD: round body, two stub legs, beak + head crest.
  quail: {
    kind: 'bird',
    accent: 0x53381f,
    beakLengthR: 0.5,
    crestHeightR: 0.7,
  },
  // Low round body bristling with spikes, small snout.
  hedgehog: {
    kind: 'hedgehog',
    accent: 0xd9c2a3,
    spikeCount: 16,
    spikeLengthR: 0.85,
  },
  // Quadruped with a big upright bushy tail + tufted ears (the squirrel read).
  redsquirrel: {
    kind: 'squirrel',
    accent: 0xe0d2b8,
    earHeightR: 0.45,
    earRadiusR: 0.18,
    tailLengthR: 1.5,
    tailRadiusR: 0.42,
  },
  // A small songbird — reuses the BIRD build (round body + beak + crest).
  robin: {
    kind: 'bird',
    accent: 0xd98b4a,
    beakLengthR: 0.45,
    crestHeightR: 0.4,
  },
  // Low broad quadruped, dark with a pale snout + small ears + a short tail.
  badger: {
    kind: 'mouse',
    accent: 0xe8e8ec,
    earHeightR: 0.22,
    earRadiusR: 0.16,
    tailLengthR: 0.5,
    tailRadiusR: 0.08,
  },
  // Tall slender quadruped with upright ears + a tiny rump tail (the deer read).
  roedeer: {
    kind: 'rabbit',
    accent: 0xf0e6d2,
    legHeightR: 1.0, // a slender deer on long legs, high above the low badger
    bodyLengthR: 1.5, // a short compact body
    earHeightR: 0.65,
    earRadiusR: 0.16,
    tailRadiusR: 0.16,
  },
  // A duck — reuses the BIRD build; long bill, no crest.
  mallard: {
    kind: 'bird',
    accent: 0xd9a441,
    beakLengthR: 0.7,
    crestHeightR: 0.15,
  },
  // Squat amphibian with two big eye-bumps (its own minimal build).
  frog: {
    kind: 'frog',
    accent: 0xcfe8a8,
    eyeRadiusR: 0.28,
  },
  // A plump alpine grouse — reuses the BIRD build (round body + beak + low crest).
  ptarmigan: {
    kind: 'bird',
    accent: 0xf0f0ec, // white winter belly
    beakLengthR: 0.4,
    crestHeightR: 0, // no crest in life
    birdLegR: 0.5, // sits tight, low on short feathered legs
    tailLengthR: 0.45, // a short rounded tail
    tailRadiusR: 0.18,
    tailCockRad: 0, // held level
  },
  // A big hare — the RABBIT build with longer ears + a pale winter coat accent.
  mountainhare: {
    kind: 'rabbit',
    accent: 0xeef0f2,
    earHeightR: 1.3,
    earRadiusR: 0.13,
    tailRadiusR: 0.2,
  },
  // A small highland wader — the BIRD build, slim beak + a pale eyestripe accent.
  dotterel: {
    kind: 'bird',
    accent: 0xf2e4c4,
    beakLengthR: 0.35,
    crestHeightR: 0, // no crest in life
    birdLegR: 1.6, // an upright plover on long legs
    neckLengthR: 0.15, // a short neck
    tailLengthR: 0.3, // a short level tail
    tailCockRad: 0,
  },
  // Riverbank (§4.2) — three river birds (reuse the BIRD build) + the vole (the MOUSE build).
  reedbunting: {
    kind: 'bird',
    accent: 0x2a2a2a, // black head
    beakLengthR: 0.4,
    crestHeightR: 0, // no crest in life
    tailLengthR: 1.2, // a medium tail that droops a little
    tailCockRad: -0.25,
  },
  // The water vole: a short round blunt body (shorter than the shared quadruped's 1.6).
  watervole: {
    kind: 'mouse',
    accent: 0x4a3b2a,
    earHeightR: 0.22,
    earRadiusR: 0.2,
    tailLengthR: 0.9,
    tailRadiusR: 0.09,
    bodyLengthR: 1.2,
  },
  greywagtail: {
    kind: 'bird',
    accent: 0xf2e04a, // lemon-yellow underparts
    beakLengthR: 0.45,
    crestHeightR: 0,
    tailLengthR: 2.0, // the longest tail of the four, held level, longer than its body
    tailCockRad: 0,
  },
  dipper: {
    kind: 'bird',
    accent: 0xffffff, // white bib
    beakLengthR: 0.4,
    crestHeightR: 0,
    tailLengthR: 1.0, // a short tail cocked steeply up, as it bobs on a midstream rock
    tailCockRad: 1.05,
  },
  // Riverbank fish-eaters (§4.1.5) — the kingfisher (bird, long dagger beak) + the otter (a
  // low quadruped, the mouse build with a long thick tail).
  kingfisher: {
    kind: 'bird',
    accent: 0xe88a4a, // orange breast
    beakLengthR: 0.9, // the long dagger bill
    crestHeightR: 0,
    tailLengthR: 0.4, // a stub of a tail, held level
    tailCockRad: 0,
  },
  // The otter: a long sleek body on short legs, with its thick tail.
  otter: {
    kind: 'mouse',
    accent: 0xcdbfa6, // pale throat
    earHeightR: 0.14,
    earRadiusR: 0.14,
    tailLengthR: 1.3,
    tailRadiusR: 0.22,
    bodyLengthR: 2.6,
    legHeightR: 0.22,
  },
  // Coast (§4.2) — four shore birds (the BIRD build) + the grey seal (the MAMMAL build, large,
  // round, tiny ears + a short tail for the flippers/read).
  linnet: {
    kind: 'bird',
    accent: 0xc0533a, // rose-pink breast
    beakLengthR: 0.4,
    crestHeightR: 0.25,
    neckLengthR: 0.15, // upright
    tailLengthR: 0.2, // a short tail
  },
  brentgoose: {
    kind: 'bird',
    accent: 0xf0f0f0, // white stern
    beakLengthR: 0.5,
    crestHeightR: 0.15,
    neckLengthR: 0.9, // the head stands on a neck
  },
  turnstone: {
    kind: 'bird',
    accent: 0xd98b4a, // tortoiseshell back
    beakLengthR: 0.45,
    crestHeightR: 0.2,
    birdLegR: 0.5, // short legs: a low, stout bird
    tailLengthR: 0.7, // a level tail behind the low body
  },
  herringgull: {
    kind: 'bird',
    accent: 0xf2c84a, // yellow bill
    beakLengthR: 0.6,
    crestHeightR: 0.15,
    wingLengthR: 2.0, // long folded wings, tips crossing past the tail
    tailLengthR: 0.4,
  },
  greyseal: {
    kind: 'mouse',
    accent: 0xdcd6cb,
    earHeightR: 0.1,
    earRadiusR: 0.1,
    tailLengthR: 0.3,
    tailRadiusR: 0.2,
  },
  // Moor (§4.2) — four moor birds (the BIRD build; the curlew's signature LONG bill) + the red
  // deer (the large RABBIT build, like the roe deer — tall ears stand in for the deer read).
  twite: {
    kind: 'bird',
    accent: 0xc77a6a, // pink rump
    beakLengthR: 0.35,
    crestHeightR: 0,
    tailLengthR: 0.95,
    tailRadiusR: 0.14,
    tailCockRad: -0.2,
  },
  stonechat: {
    kind: 'bird',
    accent: 0xd0552a, // burnt-orange breast
    beakLengthR: 0.35,
    crestHeightR: 0,
    tailLengthR: 0.78,
    tailRadiusR: 0.14,
    tailCockRad: 0.6,
  },
  redgrouse: {
    kind: 'bird',
    accent: 0xa33a2a, // red comb / red-brown
    beakLengthR: 0.35,
    crestHeightR: 0,
    birdLegR: 0.5,
    tailLengthR: 0.45,
    tailRadiusR: 0.18,
  },
  curlew: {
    kind: 'bird',
    accent: 0xe8dcc0, // pale streaky
    beakLengthR: 1.0, // the long downcurved sickle bill — its signature silhouette
    beakDroopRad: 0.45,
    crestHeightR: 0,
    birdLegR: 2.8,
    tailLengthR: 0.4,
    tailRadiusR: 0.16,
  },
  reddeer: {
    kind: 'rabbit',
    accent: 0xc8a878, // pale rump patch
    legHeightR: 1.0, // a big deer on tall legs
    bodyLengthR: 1.8, // a longer, deeper body than the roe deer's
    earHeightR: 0.55,
    earRadiusR: 0.16,
    tailRadiusR: 0.16,
  },
  // Pine Forest (§4.2) — four pinewood BIRDs, each its own outline (the crested tit alone wears a crest) + the
  // pine marten (the MOUSE build stretched long and lifted on its legs; the lithe climber's read).
  crossbill: {
    kind: 'bird',
    accent: 0xe0d2a8, // pale underparts
    beakLengthR: 0.35,
    beakDroopRad: 0.3, // the bill tipped down as it levers at a cone
    crestHeightR: 0, // no crest
    birdLegR: 0.7, // clings low to the cones
    tailLengthR: 0.6, // a short tail held level
    tailRadiusR: 0.16,
    tailCockRad: 0,
  },
  coaltit: {
    kind: 'bird',
    accent: 0xf0f0ee, // the white nape-patch
    beakLengthR: 0.3,
    crestHeightR: 0, // no crest
    tailLengthR: 0.8, // a thin tail flicked up
    tailRadiusR: 0.08,
    tailCockRad: 0.45,
  },
  crestedtit: {
    kind: 'bird',
    accent: 0xece4d4,
    beakLengthR: 0.3,
    crestHeightR: 0.55, // the signature crest — the only crest in the land
  },
  capercaillie: {
    kind: 'bird',
    accent: 0x6a3a2a, // rufous wing / red brow-wattle
    beakLengthR: 0.35,
    crestHeightR: 0, // no crest
    neckLengthR: 0.35, // the thick neck of a turkey-sized grouse
    tailLengthR: 0.9, // a broad tail fanned up behind it
    tailRadiusR: 0.45,
    tailCockRad: 1.0,
  },
  pinemarten: {
    kind: 'mouse',
    accent: 0xe8d8b0, // the cream throat-bib
    earHeightR: 0.3,
    earRadiusR: 0.16,
    bodyLengthR: 2.2, // longer than the field mouse
    legHeightR: 0.5, // higher on its legs than the otter
    tailLengthR: 1.4, // a long bushy tail
    tailRadiusR: 0.2,
  },
  // Cave (§4.2) — four bats (the BAT build: wings + ears, no beak or legs) + the eel (the EEL build:
  // a long low legless body that tapers to the tail).
  pipistrelle: {
    kind: 'bat',
    accent: 0x2e2620, // dark membrane wings
    wingSpanR: 2.6, // the smallest, wings spread
    earHeightR: 0.3,
    earRadiusR: 0.2, // short rounded ears
  },
  daubentonbat: {
    kind: 'bat',
    accent: 0xc8bca8, // pale belly (the water bat)
    wingSpanR: 3.4, // wider for its body — it skims the pool
    earHeightR: 0.25,
    earRadiusR: 0.18,
  },
  longearedbat: {
    kind: 'bat',
    accent: 0x3a3026,
    wingSpanR: 2.4,
    earHeightR: 1.0, // the enormous ears — nearly as long as the body
    earRadiusR: 0.22,
  },
  horseshoebat: {
    kind: 'bat',
    accent: 0x5a4a3a,
    wingSpanR: 2.4, // unused while the wings are wrapped
    wingsFolded: true, // hangs wrapped in its wings
    noseLeafR: 0.12, // the horseshoe nose-leaf
    earHeightR: 0.35,
    earRadiusR: 0.2,
  },
  eel: {
    kind: 'eel',
    accent: 0x9aa890, // pale underside
  },
  // Tidal/Saltmarsh (§4.2) — five crestless waders with distinct leg and bill profiles.
  dunlin: {
    kind: 'bird',
    accent: 0x3a3026, // dark belly-patch
    beakLengthR: 0.5, // a slightly long probing bill
    beakDroopRad: 0.2,
    crestHeightR: 0,
  },
  oystercatcher: {
    kind: 'bird',
    accent: 0xff7a1a, // the carrot-orange bill (the signature)
    beakLengthR: 0.9, // the long stout bill
    crestHeightR: 0,
    birdLegR: 1.4,
  },
  redshank: {
    kind: 'bird',
    accent: 0xd64a3a, // the orange-red legs/bill
    beakLengthR: 0.7,
    crestHeightR: 0,
    birdLegR: 2,
  },
  avocet: {
    kind: 'bird',
    accent: 0x1a1a20, // black cap/wing markings on white
    beakLengthR: 0.95,
    beakDroopRad: -0.45,
    crestHeightR: 0,
    birdLegR: 2.5,
  },
  knot: {
    kind: 'bird',
    accent: 0xb05a3a, // rusty breeding tone
    beakLengthR: 0.6,
    crestHeightR: 0,
    birdLegR: 0.8,
    tailLengthR: 0.22,
  },
  // Alpine/Montane (§4.2) — five summit birds (the BIRD build; reuses the bird model — NO new render
  // character). Short passerine bills + the plover's stubby bill; accents carry each bird's signature.
  // Each bird has its own outline (the profile's own words); none wears a crest.
  snowbunting: {
    kind: 'bird',
    accent: 0x3a3a40, // the dark wing-tips on the snow-white body
    beakLengthR: 0.4, // a short finch/bunting bill
    crestHeightR: 0,
    birdLegR: 0.6, // stocky, sitting low
    wingLengthR: 1.6, // long folded wings, tips trailing past the body
  },
  meadowpipit: {
    kind: 'bird',
    accent: 0x4a3a28, // the dark streaking
    beakLengthR: 0.45, // a fine pipit bill
    crestHeightR: 0,
    birdLegR: 0.9, // slim and low — it flits low over the grass
    tailLengthR: 1.4, // the long level tail
    tailCockRad: 0,
  },
  wheatear: {
    kind: 'bird',
    accent: 0xece8e2, // the bright white rump (the signature)
    beakLengthR: 0.45,
    crestHeightR: 0,
    birdLegR: 1.5, // upright on longer legs — it bounds between boulders
    tailLengthR: 0.5, // a short level tail in its white accent
  },
  goldenplover: {
    kind: 'bird',
    accent: 0x1a1a12, // the black belly + spangling
    beakLengthR: 0.35, // a short stubby plover bill
    crestHeightR: 0,
    birdLegR: 1.8, // the tallest — it stands sentinel on a hummock
    neckLengthR: 0.2, // a short neck
    tailLengthR: 0.3, // a short level tail
  },
  ringouzel: {
    kind: 'bird',
    accent: 0xe8e8ec, // the white breast-crescent gorget (the signature)
    beakLengthR: 0.5, // a thrush bill
    crestHeightR: 0,
    birdLegR: 1.2, // the mountain blackbird — a thrush's medium legs
    tailLengthR: 1.1, // a long tail held a little up
    tailCockRad: 0.2,
  },
  // §hedgerow — the connector roster (reusing the proven mouse/bird kinds; the body colour is the def's).
  bankvole: {
    kind: 'mouse',
    accent: 0xc98a5a, // paler chestnut belly
    earHeightR: 0.18, // vole — small, hidden ears (blunter than a mouse)
    earRadiusR: 0.2,
    tailLengthR: 0.9, // a short vole tail (half a mouse's)
    tailRadiusR: 0.06,
  },
  harvestmouse: {
    kind: 'mouse',
    accent: 0xf2dcae, // pale buff belly
    earHeightR: 0.26,
    earRadiusR: 0.24,
    tailLengthR: 2.0, // a long prehensile tail
    tailRadiusR: 0.04,
  },
  yellowhammer: {
    kind: 'bird',
    accent: 0xfff0a0, // bright lemon head accent
    beakLengthR: 0.45,
    crestHeightR: 0, // a bunting has no crest
    neckLengthR: 0.15, // sits up on the hedge-top to sing
    birdLegR: 1.0,
    tailLengthR: 1.4, // a long tail held level behind it
    tailRadiusR: 0.12,
    tailCockRad: 0,
  },
  whitethroat: {
    kind: 'bird',
    accent: 0xf4f1ea, // the white throat patch
    beakLengthR: 0.4,
    crestHeightR: 0, // a warbler has no crest
    birdLegR: 0.8, // sits lower in the bramble
    tailLengthR: 1.0, // a shorter tail, flicked up
    tailRadiusR: 0.1,
    tailCockRad: 0.55,
  },
  dormouse: {
    kind: 'mouse',
    accent: 0xf6d79a, // golden belly
    earHeightR: 0.28,
    earRadiusR: 0.3, // rounder ears than a field mouse
    tailLengthR: 1.6,
    tailRadiusR: 0.12, // a thick, FURRY tail (the dormouse signature)
  },
  blackcap: {
    kind: 'bird',
    accent: 0x1c1c22, // the black cap
    beakLengthR: 0.42,
    crestHeightR: 0.25,
  },
  // §migration — the estuary flyway cast (all the proven 'bird' kind; the body colour is the def's).
  bartailedgodwit: {
    kind: 'bird',
    accent: 0x2a2018, // dark-tipped long bill
    beakLengthR: 0.85, // the long, up-tilted godwit bill (the longest of the roster)
    beakDroopRad: -0.2,
    birdLegR: 2.2,
    crestHeightR: 0,
  },
  greyplover: {
    kind: 'bird',
    accent: 0x2a2a2e, // black face/belly accent
    beakLengthR: 0.32, // a short, stout plover bill
    birdLegR: 1.3,
    tailLengthR: 0.24,
    crestHeightR: 0,
  },
  wigeon: {
    kind: 'bird',
    accent: 0xe8d28a, // the cream forehead-blaze
    beakLengthR: 0.42,
    birdLegR: 0.5,
    neckLengthR: 0.15,
    tailLengthR: 0.3,
    crestHeightR: 0,
  },
  pintail: {
    kind: 'bird',
    accent: 0x5a4030, // chocolate head
    beakLengthR: 0.44,
    birdLegR: 0.5,
    neckLengthR: 0.7,
    tailLengthR: 1.2,
    tailRadiusR: 0.06,
    tailCockRad: 0.3,
    crestHeightR: 0,
  },
  sanderling: {
    kind: 'bird',
    accent: 0x2a2a2e, // black bill + legs (the pale body makes them pop)
    beakLengthR: 0.34,
    birdLegR: 1.4,
    crestHeightR: 0,
  },
  shelduck: {
    kind: 'bird',
    accent: 0xc0392b, // the bright red bill + chestnut breast-band
    beakLengthR: 0.42,
    birdLegR: 0.9,
    neckLengthR: 0.45,
    crestHeightR: 0,
  },
  ringedplover: {
    kind: 'bird',
    accent: 0xe07a1a, // the orange-and-black bill
    beakLengthR: 0.28, // a short, stubby plover bill
    birdLegR: 0.8,
    crestHeightR: 0,
  },
  // §desert — the SONORAN models (all reuse the proven ModelKinds; no new render machinery). ⚠️ The
  // tortoise uses the 'hedgehog' domed body with spikeCount:0 (spikes OFF) → a smooth low shell (a passable
  // tortoise at the low-poly scale; a dedicated model is deferred polish). The kit fox reuses the low 'mouse'
  // build (long body + big ears + a tail), like the otter/marten — a close-enough small-canid read.
  cactuswren: { kind: 'bird', accent: 0xd8c0a0, beakLengthR: 0.32 },
  roadrunner: { kind: 'bird', accent: 0xb8a878, beakLengthR: 0.4, crestHeightR: 0.14 },
  deserttortoise: { kind: 'hedgehog', accent: 0x6a5436, spikeCount: 0 }, // domed shell — spikes OFF
  jackrabbit: { kind: 'rabbit', accent: 0xd0c4a8, earHeightR: 0.72, earRadiusR: 0.16 }, // the huge heat-radiator ears
  cottontail: { kind: 'rabbit', accent: 0xe0cdb0, earHeightR: 0.5, earRadiusR: 0.16 },
  kangaroorat: { kind: 'mouse', accent: 0xf0dcb0, earHeightR: 0.3, tailLengthR: 0.95, tailRadiusR: 0.08 }, // the long balancing tail
  kitfox: { kind: 'mouse', accent: 0xe0d0b0, earHeightR: 0.6, tailLengthR: 0.8, tailRadiusR: 0.14 }, // oversized ears + a fox brush
  // §savanna — the SERENGETI models. The 4-legged grazers + the lion reuse the generic 'mouse' quadruped
  // (scaled + colored — reads as a savanna mammal); the GIRAFFE + ELEPHANT use the NEW dedicated kinds (the
  // long neck / the trunk + ears — the iconic silhouettes); the ostrich reuses 'bird' (a big flightless bird).
  // A big tawny cat, long and low (the mane is the accent tone): short legs, a long body, small round ears, a long tail.
  lion: { kind: 'mouse', accent: 0x8a6a3a, legHeightR: 0.7, bodyLengthR: 2.2, earHeightR: 0.18, earRadiusR: 0.16, tailLengthR: 1.1, tailRadiusR: 0.08 },
  // A pale equid, dark mane/stripe accent: a horse on tall legs, a long body, tall upright ears.
  zebra: { kind: 'mouse', accent: 0x33312e, legHeightR: 1.15, bodyLengthR: 1.9, earHeightR: 0.5, tailLengthR: 0.6, tailRadiusR: 0.08 },
  // Dark, a black beard accent: tall legs, a shorter deep body, low spread ears.
  wildebeest: { kind: 'mouse', accent: 0x2e2a26, legHeightR: 0.9, bodyLengthR: 1.5, earHeightR: 0.25, earRadiusR: 0.12, tailLengthR: 0.7, tailRadiusR: 0.07 },
  // Fawn, a white belly/rump accent: the longest legs for its size, a short slim body.
  gazelle: { kind: 'mouse', accent: 0xf0e8d8, legHeightR: 1.2, bodyLengthR: 1.4, earHeightR: 0.4, tailLengthR: 0.4 },
  giraffe: { kind: 'giraffe', accent: 0x9a6a3a }, // the long-neck build; brown acacia-patch accent
  elephant: { kind: 'elephant', accent: 0xe8e0d0 }, // the bulk + trunk + ear build; pale-tusk accent
  // A big flightless bird, pale neck/legs accent: long legs, a long neck lifting the head, no crest.
  ostrich: { kind: 'bird', accent: 0xe0d8c8, beakLengthR: 0.3, crestHeightR: 0, birdLegR: 3, neckLengthR: 1.2 },
} as const;

// ===========================================================================
// Missions + rank + biome unlock (Plan #8 — the progression spine)
// ===========================================================================

/** A mission requirement. The two KINDS differ ONLY in which catch-context field
 *  they read — the engine has ONE code path over these (no per-type branch). */
export type MissionRequirement =
  | { kind: 'catch-in-timephase'; phase: DayPhase; count: number }
  | { kind: 'catch-in-biome'; biome: BiomeId; count: number }
  // Catch a specific species — no tracking implied. Because a species is locked to
  // its biome + activity window, "catch the dawn robin" IS "play the woodland at
  // dawn" (the knowledge applied), without overloading track-and-catch's tracking
  // connotation onto un-tracked species (Woodland gate tune).
  | { kind: 'catch-species'; species: SpeciesId; count: number }
  // Plan #8b — TRACKING: catch a specific target species. The target only appears
  // via the tracking flow (signs + a seeded sett spawn), so catching it IS the
  // proof you tracked it. Gates on applied journal knowledge, not recall (§5.5).
  | { kind: 'track-and-catch'; species: SpeciesId; count: number }
  // §4.1b RESEARCH challenge: catch a species UNDER its biological condition(s) — a
  // MULTI-CONDITION mastery test composing the existing axes. `species` is always
  // required; `phase` and/or `bait` are OPTIONAL extra conditions (meets() ANDs the
  // PRESENT ones and SKIPS absent ones — so single-condition defs are byte-identical).
  // Composing axes is harder to auto-satisfy (the #48 non-forced core) and — because
  // BAIT is never forced (you can always catch bait-less) — it opens the ~22 phase-
  // LOCKED species as challenge subjects via their REAL diet ("the dusk insectivore,
  // fed insects"). The clue describes TRAITS, never the name (#45). Anti-accident.
  | { kind: 'research'; species: SpeciesId; phase?: DayPhase; bait?: BaitId; count: number };

export interface MissionDef {
  id: string;
  /** Which biome's mission SET this belongs to (completing the set unlocks the
   *  mapped biome — see BIOME_SET_UNLOCK). */
  biome: BiomeId;
  /** Applied-behavior framing — gates on knowledge the player USES, never grind
   *  or recall trivia (§6.5). */
  title: string;
  description: string;
  requirement: MissionRequirement;
  /** Field-Researcher rank points awarded on completion. */
  rewardPoints: number;
  /** STANDALONE missions (Plan #8b tracking, §4.1b research challenges) are optional
   *  side-quests — they do NOT count toward their biome's set-completion (so they
   *  don't gate an unlock). Omitted/false = a normal set mission. */
  standalone?: boolean;
  /** §4.1b — a one-time credit bonus on completion (research challenges). Count-1, so
   *  it can't be farmed. Kept below the biome-complete reward so discovery stays the
   *  bigger payoff. */
  creditReward?: number;
  /** §4.1b — the teaching HINT shown on a "warm miss" (a catch in this challenge's
   *  biome that doesn't satisfy it). Re-frames the trait clue; never punishes. */
  hint?: string;
}

/** §4.1b research-challenge rewards. The credit bonus is MEANINGFUL but ONE-TIME
 *  (challenges are count-1, so it can't be farmed) and BOUNDED below the
 *  biome-journal-complete reward (CREDITS.perBiomeComplete = 25) — discovery stays
 *  the bigger payoff. Rank points are modest. Tune on playtest. */
export const RESEARCH = {
  rewardPoints: 12,
  creditReward: 18,
} as const;

/** Deterministic mission order (offer + display). */
export const MISSION_ORDER: readonly string[] = [
  'meadow-survey',
  'meadow-dawn',
  'meadow-dusk',
  'woodland-survey',
  'woodland-dawn',
  'woodland-dusk',
  'track-badger',
  'wetland-survey',
  'wetland-dawn',
  'wetland-day',
  // §hedgerow — the connector chain (an early branch off the Meadow): the corridor set unlocks the copse.
  'hedgerow-survey',
  'hedgerow-edge',
  'copse-dormouse',
  // §migration — the ESTUARY hub (terminal → standalone side-quests, like the copse): the survey + the
  // migration-NAMED flyway beat. The unlock itself is owned by the unlock-the-estuary research project.
  'estuary-survey',
  'estuary-flyway',
  // §desert — the Sonoran side-quests (a terminal biome → standalone, like the estuary)
  'desert-survey',
  'desert-nocturne',
  // §savanna — the Serengeti side-quests (a terminal biome → standalone, like the desert)
  'savanna-survey',
  'savanna-hunt',
  // §lands-teach — one optional study mission for each of the Pine Forest, the Cave and the Alpine
  // (standalone: they open nothing and block nothing).
  'pineforest-capercaillie',
  'cave-eel',
  'alpine-snowbunting',
  // §4.1b research challenges (standalone — don't gate unlocks / the win). NON-FORCED
  // conditions (§4.1b-fix): the meadow round-the-clock foragers at NIGHT.
  'research-mouse-night',
  'research-rabbit-night',
  'research-rabbit-dawn',
  'research-mouse-dusk',
  // §4.4 MULTI-CONDITION challenges (standalone — fresh non-forced gate-fuel). Compose
  // species + bait [+ phase]; bait is the non-forced lever for the phase-locked species.
  'research-hedgehog-insects',
  'research-mouse-night-seeds',
  'research-otter-fish',
  // §4.2 — the MOOR's by-PLAY mastery gate (the 1st BRANCHED biome's multi-condition challenge).
  'research-ptarmigan-greens',
  // §4.2 — the PINE FOREST's by-PLAY mastery gate (a 2nd branch off the Woodland, the closed-woods biome).
  'research-squirrel-seeds',
  // §4.2 — the CAVE's by-PLAY mastery gate (the always-dark biome; a species+bait challenge, no phase).
  'research-dipper-insects',
  // §4.2 — the TIDAL's by-PLAY mastery gate (the 5th-diet biome; a species+bait challenge, no phase).
  'research-turnstone-insects',
  'research-knot-shellfish',
  // §4.2 — the ALPINE's by-PLAY mastery gate (the difficulty-ceiling biome; a species+bait challenge).
  'research-grouse-greens',
];

/**
 * The mission table — DATA. The Meadow set teaches by APPLICATION: roam + catch
 * (survey), then use time-of-day knowledge (be out at dawn / at dusk). New
 * missions are data edits. Tracking-puzzle missions (type 2) land in Plan #8b.
 */
export const MISSIONS: Record<string, MissionDef> = {
  'meadow-survey': {
    id: 'meadow-survey',
    biome: 'meadow',
    title: 'Meadow Survey',
    description: 'Get to know the meadow — catch 5 animals here.',
    requirement: { kind: 'catch-in-biome', biome: 'meadow', count: 5 },
    rewardPoints: 20,
  },
  'meadow-dawn': {
    id: 'meadow-dawn',
    biome: 'meadow',
    title: 'Dawn Patrol',
    description: 'Some animals only forage at first light. Catch 2 at dawn.',
    requirement: { kind: 'catch-in-timephase', phase: 'dawn', count: 2 },
    rewardPoints: 15,
  },
  'meadow-dusk': {
    id: 'meadow-dusk',
    biome: 'meadow',
    title: 'Dusk Watch',
    description: 'The crepuscular crowd comes out at dusk. Catch 2 at dusk.',
    requirement: { kind: 'catch-in-timephase', phase: 'dusk', count: 2 },
    rewardPoints: 15,
  },
  // Woodland set (Plan #9, gate tune) — a FOUR-WINDOW gate: the unlock now means
  // "you learned to hunt the woodland at every time of day," not "catch 4 squirrels."
  // Each window-locked species forces its window — explore (survey/day), the dawn
  // robin, the dusk roe deer, and the nocturnal badger via the tracking hunt. All
  // count-1 of a window-locked species (knowledge, not grind). track-badger now
  // GATES (no longer a standalone side-quest) — the signature lesson is required.
  'woodland-survey': {
    id: 'woodland-survey',
    biome: 'woodland',
    title: 'Into the Trees',
    description: 'Get to know the woodland — catch 4 animals among the trees.',
    requirement: { kind: 'catch-in-biome', biome: 'woodland', count: 4 },
    rewardPoints: 25,
  },
  'woodland-dawn': {
    id: 'woodland-dawn',
    biome: 'woodland',
    title: 'First Light',
    description: 'Robins sing the woodland awake. Catch the robin at dawn.',
    requirement: { kind: 'catch-species', species: 'robin', count: 1 },
    rewardPoints: 20,
  },
  'woodland-dusk': {
    id: 'woodland-dusk',
    biome: 'woodland',
    title: 'The Evening Browse',
    description: 'Roe deer step out to browse as the light fades. Catch the roe deer at dusk.',
    requirement: { kind: 'catch-species', species: 'roedeer', count: 1 },
    rewardPoints: 20,
  },
  // Plan #8b — the first TRACKING puzzle. Now a GATING mission (the woodland's
  // signature lesson is required, not optional): the journal told you the badger is
  // a nocturnal woodland digger — use that, follow the diggings to the sett at night.
  'track-badger': {
    id: 'track-badger',
    biome: 'woodland',
    title: 'On the Trail',
    description: 'Fresh diggings in the woodland. Read the signs, find the sett, and catch the badger.',
    requirement: { kind: 'track-and-catch', species: 'badger', count: 1 },
    rewardPoints: 15,
  },
  // Wetland set (Highlands content) — the FIRST Wetland gate (Wetland was terminal).
  // Teaches both wetland windows + an explore baseline (the #33 "don't ask too
  // little" shape); completing it unlocks the Highlands (the final diagonal cell).
  'wetland-survey': {
    id: 'wetland-survey',
    biome: 'wetland',
    title: 'Into the Marsh',
    description: 'Get to know the wetland — catch 3 animals among the reeds.',
    requirement: { kind: 'catch-in-biome', biome: 'wetland', count: 3 },
    rewardPoints: 25,
  },
  'wetland-dawn': {
    id: 'wetland-dawn',
    biome: 'wetland',
    title: 'Dawn Chorus',
    description: 'Frogs call from the water at first light. Catch the frog at dawn.',
    requirement: { kind: 'catch-species', species: 'frog', count: 1 },
    rewardPoints: 20,
  },
  'wetland-day': {
    id: 'wetland-day',
    biome: 'wetland',
    title: 'On the Water',
    description: 'Mallards dabble on the open water by day. Catch the mallard.',
    requirement: { kind: 'catch-species', species: 'mallard', count: 1 },
    rewardPoints: 20,
  },
  // §hedgerow — the CONNECTOR set (non-standalone → completing it unlocks the Hazel Copse). The set
  // teaches connectivity by PLAY: survey the corridor, then catch an edge specialist that only the hedge
  // holds. The unlock COPY names the route to the copse beyond.
  'hedgerow-survey': {
    id: 'hedgerow-survey',
    biome: 'hedgerow',
    title: 'Follow the Hedge',
    description: 'A hedge-line runs south from the meadow — a living corridor. Catch 4 animals along the hedgerow.',
    requirement: { kind: 'catch-in-biome', biome: 'hedgerow', count: 4 },
    rewardPoints: 25,
  },
  'hedgerow-edge': {
    id: 'hedgerow-edge',
    biome: 'hedgerow',
    title: 'Where Two Worlds Meet',
    description: 'The whitethroat scratches its song from the bramble — an edge bird, here only because field meets wood. Catch the whitethroat.',
    requirement: { kind: 'catch-species', species: 'whitethroat', count: 1 },
    rewardPoints: 20,
  },
  // §hedgerow — the COPSE's load-bearing CONNECTIVITY beat (P1: the map IS the lesson). The dormouse
  // can't cross open ground; it reached this cut-off copse ONLY along the hedge corridor — and you reach
  // it the same way (the copse's prereq IS the hedgerow). A night animal.
  'copse-dormouse': {
    id: 'copse-dormouse',
    biome: 'copse',
    title: 'The Creature the Corridor Carries',
    description: 'The hazel dormouse won’t cross the open field — it traveled the hedge to this isolated copse, just as you did. Find it by night among the hazel.',
    requirement: { kind: 'catch-species', species: 'dormouse', count: 1 },
    rewardPoints: 30,
    standalone: true, // the copse is terminal (unlocks nothing) — a connectivity challenge, not a gating set
  },
  // §migration — the ESTUARY hub's side-quests (terminal biome → standalone, like the copse). P2: migration
  // as a PLACE. The survey steps you out onto the open mud; the flyway beat NAMES the migration (turning
  // the felt headcount swing into a learned fact — these birds have come from the Arctic for the winter).
  'estuary-survey': {
    id: 'estuary-survey',
    biome: 'estuary',
    title: 'Out onto the Open Mud',
    description: 'Past the saltmarsh the land opens into the great tidal flats, where the whole flyway gathers. Catch 4 animals out on the estuary.',
    requirement: { kind: 'catch-in-biome', biome: 'estuary', count: 4 },
    rewardPoints: 30,
    standalone: true, // the estuary is terminal (unlocks nothing) — a hub side-quest, not a gating set
  },
  'estuary-flyway': {
    id: 'estuary-flyway',
    biome: 'estuary',
    title: 'Come from the Arctic',
    description: 'The bar-tailed godwit that throngs the winter mud was on the tundra in summer — it flew the East Atlantic Flyway to be here. Catch the bar-tailed godwit.',
    requirement: { kind: 'catch-species', species: 'bartailedgodwit', count: 1 },
    rewardPoints: 25,
    standalone: true, // the migration-named teaching beat — a hub side-quest, not a gating set
  },
  // §desert — the Sonoran side-quests (the desert is terminal → standalone, like the estuary). The nocturne
  // beat NAMES the lesson: come back AT NIGHT and the empty furnace is alive — the animals avoid the heat.
  'desert-survey': {
    id: 'desert-survey',
    biome: 'desert',
    title: 'Into the Heat',
    description: 'West of the shore the green gives way to hot sand, saguaro and open sky — the Sonoran Desert. Catch 4 animals out on the desert.',
    requirement: { kind: 'catch-in-biome', biome: 'desert', count: 4 },
    rewardPoints: 30,
    standalone: true, // the desert is terminal (unlocks nothing) — a hub side-quest, not a gating set
  },
  'desert-nocturne': {
    id: 'desert-nocturne',
    biome: 'desert',
    title: 'When the Desert Wakes',
    description: 'At midday the desert is an empty furnace — but the kangaroo rat is out on the cool sand after dark, when the heat has gone. Come back AT NIGHT and catch the kangaroo rat.',
    requirement: { kind: 'research', species: 'kangaroorat', phase: 'night', count: 1 },
    rewardPoints: 25,
    standalone: true, // the nocturnality-named teaching beat — find them at night (they avoid the heat)
  },
  // §savanna — the Serengeti side-quests (the savanna is terminal → standalone). The hunt beat NAMES the
  // food web: the grazing herds feed by day, the lion hunts them after dark — predator and prey, seen.
  'savanna-survey': {
    id: 'savanna-survey',
    biome: 'savanna',
    title: 'Onto the Plains',
    description: 'North of the desert the land opens into a vast sea of golden grass, dotted with flat-topped acacia — the African Savanna, alive with the great herds. Catch 4 animals out on the plains.',
    requirement: { kind: 'catch-in-biome', biome: 'savanna', count: 4 },
    rewardPoints: 30,
    standalone: true, // the savanna is terminal (unlocks nothing) — a hub side-quest, not a gating set
  },
  'savanna-hunt': {
    id: 'savanna-hunt',
    biome: 'savanna',
    title: 'The Hunter Wakes',
    description: 'By day the plains belong to the grazing herds — but after dark the lion goes hunting. The great cat at the top of the food web is out at NIGHT. Come back at night and catch the lion.',
    requirement: { kind: 'research', species: 'lion', phase: 'night', count: 1 },
    rewardPoints: 25,
    standalone: true, // the food-web teaching beat — the apex predator hunts at night
  },
  // §lands-teach — one optional study mission per late land. Standalone: opens nothing, blocks nothing,
  // never picked by the chip on its own. Seeds and greens are starting baits, so nothing waits on research or money.
  'pineforest-capercaillie': {
    id: 'pineforest-capercaillie',
    biome: 'pineforest',
    title: 'The Pinewood Giant',
    description: 'The capercaillie lives only where old pines still stand, and by day it crops pine shoots and blaeberry on the forest floor. Catch one over GREENS bait.',
    requirement: { kind: 'research', species: 'capercaillie', bait: 'greens', count: 1 },
    rewardPoints: 25,
    standalone: true,
    hint: 'Not quite — the pinewood giant eats pine shoots and blaeberry. Set out GREENS bait for it.',
  },
  'cave-eel': {
    id: 'cave-eel',
    biome: 'cave',
    title: 'From the Sargasso Sea',
    description: 'The European eel in the cave pool hatched in the Sargasso Sea and crossed the whole Atlantic to get here. Look for it in the dark water and catch it.',
    requirement: { kind: 'catch-species', species: 'eel', count: 1 },
    rewardPoints: 25,
    standalone: true,
  },
  'alpine-snowbunting': {
    id: 'alpine-snowbunting',
    biome: 'alpine',
    title: 'Nowhere Higher to Go',
    description: 'The snow bunting picks seeds from the bare scree of the highest tops. As the snow retreats, it has nowhere higher to go. Catch one over SEED bait.',
    requirement: { kind: 'research', species: 'snowbunting', bait: 'seeds', count: 1 },
    rewardPoints: 25,
    standalone: true,
    hint: 'Not quite — the snow bunting picks seeds from the scree. Set out SEED bait for it.',
  },
  // §4.1b RESEARCH challenges — standalone applied-knowledge side-quests. The clue
  // describes TRAITS (the player identifies the species from the #45 cards); the
  // condition (species + activity phase) is anti-accident; a warm miss teaches.
  //
  // §4.1b-fix: these target NON-FORCED conditions. The original three (robin@dawn,
  // badger@night, roedeer@dusk) were AUTO-SATISFIED — the woodland catch-set forces
  // exactly those window-locked species in exactly those windows, so they completed
  // invisibly and there was no "figure it out" moment. The ONLY genuinely non-forced
  // space (without the deferred bait dimension) is the 'any'-window MEADOW foragers
  // (fieldmouse, rabbit) at NIGHT — no set or the dex forces a night meadow catch, so
  // the player must CHOOSE to go look after dark. (Bait would open more — flagged as
  // the §4.1b expansion: "catch species X using its diet bait" for any species.)
  'research-mouse-night': {
    id: 'research-mouse-night',
    biome: 'meadow',
    title: 'Research: The Night Shift',
    description:
      'A round-the-clock forager of the meadow grass — out among the stems by day AND by night. Most field-watchers only meet it in daylight. Identify it from your field guide, then seek it after dark.',
    requirement: { kind: 'research', species: 'fieldmouse', phase: 'night', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not the one — you are after a round-the-clock forager of the meadow grass. Come back to the meadow after dark.',
  },
  'research-rabbit-night': {
    id: 'research-rabbit-night',
    biome: 'meadow',
    title: 'Research: Under the Moon',
    description:
      'A grazer that never strays far from its burrow — busiest at dawn and dusk, yet it still crops the meadow turf under the moon. Identify it from your field guide, then find it grazing at night.',
    requirement: { kind: 'research', species: 'rabbit', phase: 'night', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not the one — you are after a burrow-grazer that crops the turf under the moon. Look in the meadow at night.',
  },
  // §4.2 — the Riverbank's by-PLAY mastery gate (research-gated unlock, R2). NON-FORCED: the
  // rabbit is active at ANY hour, so requiring it AT DAWN is a deliberate field-craft choice
  // (normal progression never forces a dawn rabbit — the #48 inverse holds). Doable in the
  // always-open Meadow with the starter (anti-wall); a count-1 standalone challenge.
  'research-rabbit-dawn': {
    id: 'research-rabbit-dawn',
    biome: 'meadow',
    title: 'Research: The Dawn Watch',
    description:
      'A grazer busiest at dawn and dusk, yet found at any hour — most field-watchers meet it by day. Prove your early-rising field-craft: find a rabbit cropping the meadow at first light.',
    requirement: { kind: 'research', species: 'rabbit', phase: 'dawn', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not the one — be out at DAWN for a meadow grazer at first light.',
  },
  // §4.2 — the Coast's by-PLAY mastery gate. NON-FORCED: the fieldmouse forages at ANY hour, so
  // requiring it AT DUSK is a deliberate field-craft choice (normal play never forces a dusk
  // mouse — the #48 inverse holds). Doable in the always-open Meadow with the starter.
  'research-mouse-dusk': {
    id: 'research-mouse-dusk',
    biome: 'meadow',
    title: 'Research: The Evening Watch',
    description:
      'A round-the-clock forager of the meadow grass, out at every hour — most field-watchers meet it by day. Catch a field mouse at DUSK, as the light fades.',
    requirement: { kind: 'research', species: 'fieldmouse', phase: 'dusk', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not the one — seek a meadow forager at DUSK, as the light fades.',
  },
  // §4.4 MULTI-CONDITION challenges — compose the existing axes (species + bait [+ phase]).
  // NON-FORCED via BAIT: you can always catch bait-less (the anti-lockout valve), so requiring
  // a species' REAL diet bait is a deliberate, knowledge-applying choice — and it opens the
  // phase-LOCKED species (whose phase is forced) as challenge subjects. Standalone (gates
  // nothing yet) — fresh non-forced gate-fuel for World Expansion + richer research.

  // 2-condition (species + bait): the dusk INSECTIVORE, fed its diet. The hedgehog is
  // dusk-locked, so phase can't be the lever — bait is. (#48: a bait-less hedgehog won't do.)
  'research-hedgehog-insects': {
    id: 'research-hedgehog-insects',
    biome: 'meadow',
    title: 'Research: The Hedgehog’s Table',
    description:
      'A snuffling insectivore of the meadow edge, abroad at dusk — it hunts beetles, worms and slugs. Identify it from your field guide, then prove you know its table: catch one over INSECT bait.',
    requirement: { kind: 'research', species: 'hedgehog', bait: 'insects', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — set out INSECT bait for the meadow insectivore, the food it truly hunts.',
  },

  // 3-condition (species + phase + bait): the sparing escalation — the round-the-clock
  // seed-eater, AT NIGHT, over its SEED diet. Maximally non-forced (two applied facts).
  'research-mouse-night-seeds': {
    id: 'research-mouse-night-seeds',
    biome: 'meadow',
    title: 'Research: The Midnight Granary',
    description:
      'A round-the-clock forager of the meadow grass — a seed-eater out among the stems at every hour. Prove you know both its clock and its diet: catch one AT NIGHT over SEED bait.',
    requirement: { kind: 'research', species: 'fieldmouse', phase: 'night', bait: 'seeds', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — the round-the-clock grass forager, AT NIGHT, over SEED bait (its true diet).',
  },

  // 2-condition (species + bait): the dusk PISCIVORE, fed fish. ⚠️ Fish bait is research-gated
  // (study-aquatic-life, #71), so this is completable ONLY once fish bait is accessible — it is
  // STANDALONE and gates nothing, so it can never wall progression before then.
  'research-otter-fish': {
    id: 'research-otter-fish',
    biome: 'riverbank',
    title: 'Research: The River’s Hunter',
    description:
      'A sleek hunter of the riverbank, working the water at dusk for fish. Identify it from your field guide, then prove you know its prey: catch one over FISH bait.',
    requirement: { kind: 'research', species: 'otter', bait: 'fish', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — the riverbank’s dusk hunter takes FISH; set out fish bait for it.',
  },
  // §4.2 — the MOOR's multi-condition mastery gate (the #92 unblock in action — the 1st biome to
  // use it for an access gate). The ACTIVITY is in the HIGHLANDS (the prereq, an already-accessed
  // biome) → it's the #37 breadcrumb, never a wall. NON-FORCED via BAIT: the ptarmigan is
  // catchable bait-less in normal play, so requiring its REAL diet (greens — it crops heather and
  // alpine shoots) is a deliberate field-craft choice that teaches the bird's diet (#48 inverse:
  // normal Highlands progression never forces a greens-baited ptarmigan). A 2-condition challenge
  // (species + bait); the unlock-the-moor project wraps it (R2), double-enforced by isUnlockGateMet.
  'research-ptarmigan-greens': {
    id: 'research-ptarmigan-greens',
    biome: 'highlands',
    title: 'Research: The High Grazer',
    description:
      'A ground bird of the highest tops, cropping young heather and alpine shoots by day. Identify it from your field guide, then prove you know its table: catch one over GREENS bait.',
    requirement: { kind: 'research', species: 'ptarmigan', bait: 'greens', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — set out GREENS bait for the high-tops grazer, the heather shoots it truly crops.',
  },
  // §4.2 — the PINE FOREST's multi-condition mastery gate (the #92 unblock). The ACTIVITY is in the
  // WOODLAND (the prereq, an already-accessed biome) → the #37 breadcrumb, never a wall. NON-FORCED via
  // BAIT: the red squirrel is catchable bait-less in normal play, so requiring its REAL diet (seeds —
  // it hoards cones and nuts) is a deliberate field-craft choice that teaches the squirrel's table
  // (#48 inverse: normal Woodland play never forces a seed-baited squirrel). A 2-condition challenge
  // (species + bait); the unlock-the-pineforest project wraps it (R2), double-enforced by isUnlockGateMet.
  'research-squirrel-seeds': {
    id: 'research-squirrel-seeds',
    biome: 'woodland',
    title: 'Research: The Cone-Hoarder',
    description:
      'A russet climber of the woods, hoarding seeds and cones by day. Identify it from your field guide, then prove you know its table: catch one over SEED bait.',
    requirement: { kind: 'research', species: 'redsquirrel', bait: 'seeds', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — set out SEED bait for the russet woodland climber, the cones and nuts it truly hoards.',
  },
  // §4.2 — the CAVE's multi-condition mastery gate (the #92 unblock). ⚠️ SPECIES + BAIT, NEVER phase
  // (the cave's "always dark" must never appear to interact with a phase requirement). The ACTIVITY is
  // in the prereq RIVERBANK → the #37 breadcrumb, never a wall. NON-FORCED via BAIT: the dipper is
  // catchable bait-less, so requiring its REAL diet (insects — it prises caddis larvae from the bed)
  // is a deliberate field-craft choice (#48 inverse). The unlock-the-cave project wraps it (R2).
  'research-dipper-insects': {
    id: 'research-dipper-insects',
    biome: 'riverbank',
    title: 'Research: The Underwater Walker',
    description:
      'A plump white-bibbed bird of fast rivers that walks UNDERWATER for its food by day. Identify it from your field guide, then prove you know its table: catch one over INSECT bait.',
    requirement: { kind: 'research', species: 'dipper', bait: 'insects', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — set out INSECT bait for the river’s underwater walker, the caddis larvae it truly takes.',
  },
  // §4.2 — the TIDAL/SALTMARSH multi-condition mastery gate (the #92 unblock). SPECIES + BAIT, no phase.
  // The ACTIVITY is in the prereq COAST → the #37 breadcrumb, never a wall. NON-FORCED via BAIT: the
  // turnstone is catchable bait-less, so requiring its REAL diet (insects — it levers inverts from under
  // weed and stones) is a deliberate field-craft choice (#48 inverse). unlock-the-tidal wraps it (R2).
  'research-turnstone-insects': {
    id: 'research-turnstone-insects',
    biome: 'coast',
    title: 'Research: The Stone-Turner',
    description:
      'A stout little shorebird that flips over seaweed and stones for the invertebrates beneath by day. Identify it from your field guide, then prove you know its table: catch one over INSECT bait.',
    requirement: { kind: 'research', species: 'turnstone', bait: 'insects', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — set out INSECT bait for the shore’s stone-turner, the small creatures it levers from under the weed.',
  },
  // §migration — the ESTUARY mastery gate (the #92 pattern). SPECIES + BAIT, no phase. The ACTIVITY is in
  // the prereq TIDAL → the #37 breadcrumb, never a wall. NON-FORCED via BAIT: the knot is catchable
  // bait-less, so requiring its REAL diet (shellfish — the tiny molluscs it probes from the mud) is a
  // deliberate field-craft choice (#48 inverse). unlock-the-estuary wraps it (R2).
  'research-knot-shellfish': {
    id: 'research-knot-shellfish',
    biome: 'tidal',
    title: 'Research: The Smoke over the Mud',
    description:
      'A gray shorebird of the great flocks, probing the estuary mud for tiny shellfish by day — it winters here in tens of thousands from the high Arctic. Identify it from your field guide, then prove you know its table: catch one over SHELLFISH bait.',
    requirement: { kind: 'research', species: 'knot', bait: 'shellfish', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — set out SHELLFISH bait for the mudflat’s great gray flocks, the tiny molluscs the knot probes from the mud.',
  },
  // §4.2 — the ALPINE/MONTANE multi-condition mastery gate (the #92 unblock) — the hardest endgame gate.
  // SPECIES + BAIT, no phase. The ACTIVITY is in the prereq MOOR → the #37 breadcrumb, never a wall.
  // NON-FORCED via BAIT: the red grouse is catchable bait-less, so requiring its REAL diet (greens — it
  // crops young heather shoots, the bird of the managed moor) is a deliberate field-craft choice (#48
  // inverse: normal Moor play never forces a greens-baited grouse). unlock-the-alpine wraps it (R2).
  'research-grouse-greens': {
    id: 'research-grouse-greens',
    biome: 'moor',
    title: 'Research: The Bird of the Heather',
    description:
      'A plump red-brown game bird that crops young heather shoots by day, bursting up from the heather underfoot. Identify it from your field guide, then prove you know its table: catch one over GREENS bait.',
    requirement: { kind: 'research', species: 'redgrouse', bait: 'greens', count: 1 },
    rewardPoints: RESEARCH.rewardPoints,
    creditReward: RESEARCH.creditReward,
    standalone: true,
    hint: 'Not quite — set out GREENS bait for the moor’s heather bird, the young shoots it truly crops.',
  },
};

/** Completing ALL of a biome's missions unlocks the mapped biome (lateral reward
 *  — a new region + its species, not flat power, §5.5). */
// ⚠️ Successor ARRAYS (not a single id) so the chain can FORK — the §4.2 branch (the world goes
// 2D). The existing biomes keep single-element arrays (behaviour-neutral); the Highlands forks to
// BOTH the Riverbank and the Moor. Every consumer iterates the array.
export const BIOME_SET_UNLOCK: Partial<Record<BiomeId, readonly BiomeId[]>> = {
  meadow: ['woodland', 'hedgerow'], // §hedgerow — the Meadow set forks to the Woodland AND the corridor
  hedgerow: ['copse'], // §hedgerow — the corridor's set opens the isolated Hazel Copse (the linear chain)
  woodland: ['wetland', 'pineforest'], // §4.2 — the BRANCH: the Woodland set unlocks BOTH (pine is research-gated)
  wetland: ['highlands'],
  highlands: ['riverbank', 'moor'], // §4.2 — the 1st BRANCH: the Highlands set unlocks BOTH
  riverbank: ['coast', 'cave'], // §4.2 — the Riverbank forks: the sea (Coast) AND underground (Cave)
  coast: ['tidal', 'desert'], // §4.2 — the saltmarsh/estuary arm; §desert — AND the Sonoran desert (the Coast forks to BOTH, each research-gated by its own unlock-the-X project, like the Riverbank→Coast+Cave)
  desert: ['savanna'], // §savanna — the Desert's single arm: the African savanna (the desert grades into the great grass plains; research-gated by unlock-the-savanna)
  moor: ['alpine'], // §4.2 — the Moor's first arm: the alpine summit (a single-successor extension; was a terminus)
  tidal: ['estuary'], // §migration — the Tidal's first arm: the open estuary mudflats (was a terminus; research-gated)
};

/** §4.1c ESCALATING knowledge gates: in ADDITION to the catch-set, a biome's unlock
 *  may require completing research challenge(s) — demonstrated MASTERY, not just
 *  catch-counts. The ramp is gradual: earlier gates have NO entry (gentle, unchanged);
 *  only the LAST gate (Wetland→Highlands) adds a required challenge. ANTI-WALL: the
 *  required challenge is research-mouse-night (fieldmouse@night) — the EASIEST species,
 *  in the always-open starting Meadow, learnable from the very start, and the world is
 *  open so the player can always return there at night. Passable by UNDERSTANDING, never
 *  a wall (#37 shows the requirement). A biome with no entry gates on its catch-set alone. */
export const BIOME_GATE_CHALLENGES: Partial<Record<BiomeId, readonly string[]>> = {
  wetland: ['research-mouse-night'],
  // §4.2 — reaching the Riverbank is ESCALATED like the Highlands: the Highlands set AND a
  // by-PLAY mastery challenge (research-rabbit-dawn, a NON-FORCED dawn catch). The
  // unlock-the-riverbank research project wraps it (R2 generalized).
  highlands: ['research-rabbit-dawn'],
  // §4.2 — reaching the Coast: a by-PLAY mastery challenge (research-mouse-dusk, a NON-FORCED
  // dusk catch). ⚠️ This uses the LAST free non-forced slot — the any-window species
  // (fieldmouse/rabbit) × the free phases (night/dawn/dusk) are now ALL used; the NEXT biome
  // needs a mission-system enhancement for more non-forced-challenge variety (logged).
  riverbank: ['research-mouse-dusk'],
};

// ===========================================================================
// Research spine (§4.1.4 — R0a: the data model)
// ===========================================================================

/**
 * What in-game ACTIVITY advances a research project. ACTIONS ONLY — a catch of a
 * species / in a biome / at a phase — the teaching axes the player already plays. ⚠️
 * NEVER time-elapsed (not wall-clock, not even in-game day-cycles): research is a
 * reward for PLAYING, never a passive timer (P8). The count is SMALL (anti-grind), and
 * the activity is reachable with the starter gear in an unlocked biome (anti-wall).
 */
export type ResearchActivity =
  | { kind: 'catch-species'; species: SpeciesId; count: number }
  | { kind: 'catch-in-biome'; biome: BiomeId; count: number }
  | { kind: 'catch-in-phase'; phase: DayPhase; count: number };

/**
 * What completing a project unlocks. R0a defines the TYPE; the consumers wire the
 * EFFECT later: `journal-layer` = a deeper dex entry the JournalPanel reads (R0b);
 * `grant-tool` = own a net via grantTool (R1); `shop-access` / `biome-access` (R1/R2).
 */
export type ResearchReward =
  | { kind: 'journal-layer'; layer: string }
  | { kind: 'grant-tool'; toolId: ToolId }
  | { kind: 'shop-access'; key: string }
  | { kind: 'biome-access'; biome: BiomeId }
  // §4.1.5 — unlock a research-gated BAIT for purchase in the shop (the 4th reward kind,
  // mirroring grant-tool / biome-access). "Is it unlocked" derives from the completed project.
  | { kind: 'bait-access'; bait: BaitId };

export interface ResearchProject {
  id: string;
  /** The AREA this project CONCERNS — its panel grouping (the research panel groups by
   *  area). A `biome-access` project belongs to the area it OPENS (its breadcrumb lives
   *  in that area's section); an internal project belongs to where its activity happens.
   *  A pure DATA tag — the engine never reads it; only the panel groups by it. */
  area: BiomeId;
  name: string;
  /** Naturalist framing — what it studies (P2/P5). */
  blurb: string;
  /** Credits to START the project (a sink — play is what ADVANCES it, not credits). */
  cost: number;
  /** The in-game ACTION that advances it. */
  activityRequirement: ResearchActivity;
  /** Optional credits to COMPLETE once the activity is done (a sink, not a lock). */
  creditTopUp?: number;
  /** ⚠️ A §4.1c mastery-challenge id (R2). Satisfied ONLY by `journal.missions[id]`
   *  completion — i.e. by PLAY (#48). Credits/activity CANNOT satisfy it (structural —
   *  research wraps a knowledge gate it cannot bypass; P1/P2/P3). */
  knowledgeRequirement?: string;
  /** Project ids that must be complete first. */
  prereq?: readonly string[];
  reward: ResearchReward;
}

/**
 * The research registry (read by the engine, like MISSIONS). R0a ships a small set of
 * low-stakes "research an animal / a habitat, learn more about it" projects whose reward
 * is a journal-knowledge layer — new + OPTIONAL, entangled with no critical path. R0b
 * adds the UI + applies the journal-layer effect; R1/R2 add the migrating projects.
 */
export const RESEARCH_PROJECTS: Record<string, ResearchProject> = {
  'study-hedgehog': {
    id: 'study-hedgehog',
    area: 'meadow',
    name: 'The Hedgehog at Dusk',
    blurb: 'Spend evenings with the meadow hedgehog to fill out its field-guide page.',
    cost: 8,
    activityRequirement: { kind: 'catch-species', species: 'hedgehog', count: 3 },
    reward: { kind: 'journal-layer', layer: 'hedgehog' },
  },
  'study-after-dark': {
    id: 'study-after-dark',
    area: 'meadow',
    name: 'Nocturnal Field Study',
    blurb: 'Work the meadow after dark — but first prove you can find a round-the-clock forager at night.',
    cost: 10,
    activityRequirement: { kind: 'catch-in-phase', phase: 'night', count: 3 },
    creditTopUp: 10, // a top-up to write up the study (a sink)
    knowledgeRequirement: 'research-mouse-night', // by PLAY only (#48) — never bought
    // R0b: the layer is a SPECIES id — completing this reveals the field mouse's research
    // note (the round-the-clock nocturnal forager the night challenge is about).
    reward: { kind: 'journal-layer', layer: 'fieldmouse' },
  },
  // R1 — the biome NETS are earned through research (study the habitat -> earn its gear,
  // P5). Research is the SINGLE acquisition path (the shop-buy retired); the activity is
  // done with the STARTER net (anti-lockout — you never need a net to earn a net).
  'study-the-wetland': {
    id: 'study-the-wetland',
    area: 'wetland',
    name: 'The Water’s Edge',
    blurb: 'Learn how the wetland’s creatures use the open water — and how to reach across it. Earns the dip-net.',
    cost: 20,
    activityRequirement: { kind: 'catch-in-biome', biome: 'wetland', count: 4 },
    reward: { kind: 'grant-tool', toolId: 'dip-net' },
  },
  'study-the-uplands': {
    id: 'study-the-uplands',
    area: 'highlands',
    name: 'The Open Tops',
    blurb: 'Learn the open highland ground, where there is no cover to close the gap. Earns the throwing net.',
    cost: 20,
    activityRequirement: { kind: 'catch-in-biome', biome: 'highlands', count: 4 },
    reward: { kind: 'grant-tool', toolId: 'throwing-net' },
  },
  // R2 (the finale) — the §4.1c Wetland->Highlands gate, WRAPPED in research. The Highlands
  // unlock now flows through this project's biome-access reward instead of auto-firing on
  // isBiomeGateMet. ⚠️ DOUBLE-enforced knowledge-by-play: the mastery challenge
  // (research-mouse-night) is required BOTH as this project's knowledgeRequirement (R0a
  // structural — un-bypassable by credits/activity) AND by the dispatch's isBiomeGateMet
  // re-check (the wetland set + the challenge). cost 0 — ZERO wall risk on core progression;
  // the gate's meaning is "demonstrate you understand this place" (mastery + the activity),
  // never a paywall (the credit sink lives in the OPTIONAL R0b/R1 projects).
  'unlock-the-highlands': {
    id: 'unlock-the-highlands',
    area: 'highlands',
    name: 'Highlands Access',
    blurb: 'Study the wetland thoroughly, then prove your tracking mastery — and the route up to the highlands opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'wetland', count: 4 },
    knowledgeRequirement: 'research-mouse-night', // the §4.1c mastery challenge — by PLAY only
    reward: { kind: 'biome-access', biome: 'highlands' },
  },
  // §4.2 — RIVERBANK access (R2's pattern, generalized to the first NEW biome). cost 0 (the
  // Riverbank's species are win-required -> zero wall risk on core progression, like the
  // Highlands). knowledgeRequirement = research-rabbit-dawn (a NON-FORCED mastery challenge,
  // by PLAY) — double-enforced with the isUnlockGateMet re-check (the highlands set + the same
  // challenge). The activity is highlands study (you're there by now).
  'unlock-the-riverbank': {
    id: 'unlock-the-riverbank',
    area: 'riverbank',
    name: 'Riverbank Access',
    blurb: 'Master the high tops, prove your dawn field-craft, and the route down to the riverbank opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'highlands', count: 4 },
    knowledgeRequirement: 'research-rabbit-dawn', // by PLAY only — the non-forced dawn catch
    reward: { kind: 'biome-access', biome: 'riverbank' },
  },
  // §4.1.5 — the FISH diet, research-gated (the 4th reward kind: bait-access). OPTIONAL
  // convenience (fish bait is a ×3.5 multiplier, never required — the kingfisher/otter are
  // catchable bait-less), so it carries a credit COST (a sink) and NO knowledgeRequirement
  // (not core-progression). Completing it unlocks fish bait for purchase in the Field Supply.
  'study-aquatic-life': {
    id: 'study-aquatic-life',
    area: 'riverbank',
    name: 'Aquatic Life',
    blurb: 'Study the river’s fish-eaters until you can match their diet — then the Field Supply stocks fish bait.',
    cost: 15,
    activityRequirement: { kind: 'catch-in-biome', biome: 'riverbank', count: 4 },
    reward: { kind: 'bait-access', bait: 'fish' },
  },
  // §4.2 — the SHELLFISH diet (the 5th), research-gated like fish (bait-access). OPTIONAL convenience —
  // shellfish bait is NEVER required (the oystercatcher + knot are catchable bait-less), so it carries a
  // credit COST (a sink), NO knowledgeRequirement (not core-progression). Completing it stocks shellfish
  // bait in the Field Supply. The exact study-aquatic-life pattern.
  'study-the-shellfish-eaters': {
    id: 'study-the-shellfish-eaters',
    area: 'tidal',
    name: 'The Shellfish Eaters',
    blurb: 'Study the estuary’s shellfish-feeders until you can match their diet — then the Field Supply stocks shellfish bait.',
    cost: 15,
    activityRequirement: { kind: 'catch-in-biome', biome: 'tidal', count: 4 },
    reward: { kind: 'bait-access', bait: 'shellfish' },
  },
  // §4.2 — COAST access (R2's pattern again). cost 0 (Coast's species are win-required -> anti-
  // wall). knowledgeRequirement = research-mouse-dusk (a NON-FORCED dusk catch, by play —
  // double-enforced with the isUnlockGateMet re-check). The activity is riverbank study.
  'unlock-the-coast': {
    id: 'unlock-the-coast',
    area: 'coast',
    name: 'Coast Access',
    blurb: 'Follow the river to where it meets the sea, and learn the dusk meadow — then the shore opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'riverbank', count: 4 },
    knowledgeRequirement: 'research-mouse-dusk', // by PLAY only — the non-forced dusk catch
    reward: { kind: 'biome-access', biome: 'coast' },
  },
  // §4.2 — MOOR access (R2's pattern), the 1st BRANCHED biome: the Highlands set now forks to
  // BOTH the Riverbank AND the Moor (BIOME_SET_UNLOCK.highlands). cost 0 (the Moor's species are
  // win-required → zero wall risk, like the other access gates). knowledgeRequirement =
  // research-ptarmigan-greens, a NON-FORCED multi-condition mastery challenge (#92) — double-
  // enforced with the isUnlockGateMet re-check (the Highlands set + research-rabbit-dawn, the
  // shared source gate). The activity is highlands study (you're there by now, having branched).
  'unlock-the-moor': {
    id: 'unlock-the-moor',
    area: 'moor',
    name: 'Moorland Access',
    blurb: 'Range east across the high tops, learn the ptarmigan’s table, and the route onto the open moor opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'highlands', count: 4 },
    knowledgeRequirement: 'research-ptarmigan-greens', // by PLAY only — the non-forced multi-condition catch
    reward: { kind: 'biome-access', biome: 'moor' },
  },
  // §4.2 — PINE FOREST access (R2's pattern), a 2nd arm off the WOODLAND set (BIOME_SET_UNLOCK.woodland
  // forks to BOTH the Wetland AND the Pine Forest). cost 0 (the Pine species are win-required → zero
  // wall risk). knowledgeRequirement = research-squirrel-seeds, a NON-FORCED multi-condition mastery
  // challenge (#92) — double-enforced with the isUnlockGateMet re-check (the Woodland set). The
  // activity is woodland study (you're there early, having branched off the broadleaf wood).
  'unlock-the-pineforest': {
    id: 'unlock-the-pineforest',
    area: 'pineforest',
    name: 'Pine Forest Access',
    blurb: 'Press deeper than the broadleaf wood, learn the squirrel’s table, and the old pine forest opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'woodland', count: 4 },
    knowledgeRequirement: 'research-squirrel-seeds', // by PLAY only — the non-forced multi-condition catch
    reward: { kind: 'biome-access', biome: 'pineforest' },
  },
  // §4.2 — CAVE access (R2's pattern), a 2nd arm off the RIVERBANK set (BIOME_SET_UNLOCK.riverbank
  // forks to BOTH the Coast AND the Cave — the river goes underground). cost 0 (the Cave species are
  // win-required → zero wall risk). knowledgeRequirement = research-dipper-insects, a NON-FORCED
  // SPECIES+BAIT mastery challenge (#92, no phase) — double-enforced with isUnlockGateMet. The activity
  // is riverbank study (you're there by now).
  'unlock-the-cave': {
    id: 'unlock-the-cave',
    area: 'cave',
    name: 'Cave Access',
    blurb: 'Follow the river to where it vanishes underground, learn the dipper’s table, and the cave opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'riverbank', count: 4 },
    knowledgeRequirement: 'research-dipper-insects', // by PLAY only — the non-forced species+bait catch
    reward: { kind: 'biome-access', biome: 'cave' },
  },
  // §4.2 — TIDAL/SALTMARSH access (R2's pattern), the COAST's first arm (a single-successor extension —
  // the estuary east of the shore). cost 0 (the Tidal species are win-required → anti-wall).
  // knowledgeRequirement = research-turnstone-insects, a NON-FORCED species+bait challenge (#92) —
  // double-enforced with isUnlockGateMet. The activity is coast study (you're there by now).
  'unlock-the-tidal': {
    id: 'unlock-the-tidal',
    area: 'tidal',
    name: 'Saltmarsh Access',
    blurb: 'Follow the shore east to where the river meets the sea, learn the turnstone’s table, and the saltmarsh opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'coast', count: 4 },
    knowledgeRequirement: 'research-turnstone-insects', // by PLAY only — the non-forced species+bait catch
    reward: { kind: 'biome-access', biome: 'tidal' },
  },
  // §4.2 — ALPINE/MONTANE access (R2's pattern), the MOOR's first arm (a single-successor extension — the
  // bare summit east of the heather, the difficulty ceiling). cost 0 (the Alpine species are win-required
  // → anti-wall). knowledgeRequirement = research-grouse-greens, a NON-FORCED species+bait challenge
  // (#92) — double-enforced with isUnlockGateMet. The activity is moor study (you're there by now).
  'unlock-the-alpine': {
    id: 'unlock-the-alpine',
    area: 'alpine',
    name: 'Summit Access',
    blurb: 'Climb east off the heather to the bare rocky tops, learn the red grouse’s table, and the alpine summit opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'moor', count: 4 },
    knowledgeRequirement: 'research-grouse-greens', // by PLAY only — the non-forced species+bait catch
    reward: { kind: 'biome-access', biome: 'alpine' },
  },
  // §migration — ESTUARY access (R2's pattern), the TIDAL's first arm (a single-successor extension — the
  // open mudflats east of the saltmarsh, tier 7). cost 0 (the Estuary species are win-required → anti-wall).
  // knowledgeRequirement = research-knot-shellfish, a NON-FORCED species+bait challenge (#92) — double-
  // enforced with isUnlockGateMet (the tidal set + this gate). The activity is tidal study (you're there by now).
  'unlock-the-estuary': {
    id: 'unlock-the-estuary',
    area: 'estuary',
    name: 'Estuary Access',
    blurb: 'Press east past the saltmarsh to the great tidal flats, learn the knot’s table, and the open estuary opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'tidal', count: 4 },
    knowledgeRequirement: 'research-knot-shellfish', // by PLAY only — the non-forced species+bait catch
    reward: { kind: 'biome-access', biome: 'estuary' },
  },
  // §desert — RESEARCH-gated off the Coast (the deep-chain pattern: the Coast's catch-set is vacuous, so the
  // unlock is owned by THIS project, not isBiomeGateMet). ⚠️ NO knowledgeRequirement — the non-forced
  // challenge slots are spent (logged at the Coast), so this gates on the ACTIVITY alone (catch 4 on the
  // Coast); no new challenge mission. cost 0 (a route project, like the other unlock-the-X).
  'unlock-the-desert': {
    id: 'unlock-the-desert',
    area: 'desert',
    name: 'Desert Access',
    blurb: 'Press west off the shore, where the green gives way to hot sand — work the coast’s life, and the Sonoran Desert opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'coast', count: 4 },
    reward: { kind: 'biome-access', biome: 'desert' },
  },
  // §savanna — SAVANNA access (the proven unlock-the-X pattern, like the Desert). cost 0 (win-required →
  // anti-wall). The desert grades into the great grass plains. Research-gated off the Desert activity.
  'unlock-the-savanna': {
    id: 'unlock-the-savanna',
    area: 'savanna',
    name: 'Savanna Access',
    blurb: 'North of the desert the sand gives way to a sea of golden grass — work the desert’s life, and the great African Savanna opens.',
    cost: 0,
    activityRequirement: { kind: 'catch-in-biome', biome: 'desert', count: 4 },
    reward: { kind: 'biome-access', biome: 'savanna' },
  },
  // §savanna — the 6th-diet MEAT bait (the proven shellfish-bait pattern: an OPTIONAL sink, never required —
  // the lion is catchable bait-less, meat just eases it). Study the savanna's hunters → the Field Supply stocks meat.
  'study-the-savanna-hunters': {
    id: 'study-the-savanna-hunters',
    area: 'savanna',
    name: 'The Hunters',
    blurb: 'Study the savanna’s great cat until you can match its diet — then the Field Supply stocks meat bait.',
    cost: 15,
    activityRequirement: { kind: 'catch-in-biome', biome: 'savanna', count: 4 },
    reward: { kind: 'bait-access', bait: 'meat' },
  },
};

/** Deterministic project order (offer + display). */
export const RESEARCH_ORDER: readonly string[] = [
  'study-hedgehog',
  'study-after-dark',
  'study-the-wetland',
  'study-the-uplands',
  'unlock-the-highlands',
  'unlock-the-riverbank',
  'study-aquatic-life',
  'unlock-the-coast',
  'unlock-the-moor', // §4.2 — the 1st BRANCHED biome (off the Highlands set, beside the Riverbank)
  'unlock-the-pineforest', // §4.2 — the closed-woods biome (a 2nd arm off the Woodland set)
  'unlock-the-cave', // §4.2 — the always-dark biome (a 2nd arm off the Riverbank set)
  'study-the-shellfish-eaters', // §4.2 — the 5th-diet bait (OPTIONAL sink, never required)
  'unlock-the-tidal', // §4.2 — the saltmarsh/estuary (the Coast's first arm)
  'unlock-the-alpine', // §4.2 — the alpine summit (the Moor's first arm; the difficulty ceiling)
  'unlock-the-estuary', // §migration — the open estuary mudflats (the Tidal's first arm; tier 7)
  'unlock-the-desert', // §desert — the Sonoran desert (the Coast's 2nd arm; the first worldwide-by-design biome)
  'unlock-the-savanna', // §savanna — the African savanna (the Desert's arm; the first worldwide-rebalance biome, R1)
  'study-the-savanna-hunters', // §savanna — the 6th-diet MEAT bait (OPTIONAL sink, never required)
];

// ===========================================================================
// Tracking puzzle (Plan #8b)
// ===========================================================================

/** A procedural ground sign (paw-prints / dug earth) marking a tracking region.
 *  Static DATA, placed like HIDING_SPOTS; signs MARK a region, not a step trail. */
export interface TrackSignDef {
  biome: BiomeId;
  x: number;
  y: number;
  /** Investigate radius — the player within this distance reads the sign. */
  radius: number;
}

/**
 * The badger tracking puzzle. The SETT is the region the target dens in (and where
 * its hidden spawn is biased to, at night); the SIGNS cluster around it so a player
 * who knows "badger = nocturnal woodland digger" can reason toward it. All in the
 * woodland; the journal facts (night + woodland) are the real clue.
 */
export const TRACKING = {
  /** Which species this first tracking puzzle targets. */
  target: 'badger' as SpeciesId,
  /** The sett region — a point + radius in the woodland (biology-consistent: deep
   *  in the trees, away from the meadow edge). The hidden spawn lands here. */
  sett: { biome: 'woodland' as BiomeId, x: -8, y: 46, radius: 4.0 },
  /** The target's hidden spawn reveals when the player is within this distance of
   *  the sett (at night) — it appears as you reach the signed region, not the
   *  moment you enter the woodland. */
  revealRadius: 12,
  /** Teaching hints (the wrong-guess-TEACHES rule, §6.5) — they use the species'
   *  real facts; they NEVER reset progress. */
  freshHint: 'Fresh diggings — a badger passed here recently.',
  coldHint: 'These tracks are cold — badgers only forage at night.',
} as const;

/** Procedural signs around the sett — they mark the region (a loose cluster
 *  pointing inward), NOT a node-to-node breadcrumb trail. */
export const TRACK_SIGNS: readonly TrackSignDef[] = [
  { biome: 'woodland', x: 2, y: 30, radius: 2.4 },
  { biome: 'woodland', x: -3, y: 37, radius: 2.4 },
  { biome: 'woodland', x: -6, y: 42, radius: 2.4 },
];

/** How a track sign renders — a little cluster of flat dark dug-earth marks on
 *  the ground (zero-asset). Built once, deterministic (golden-angle spread). */
export const SIGN_RENDER = {
  color: 0x3a2a1c,
  markCount: 5,
  markRadius: 0.22,
  markHeight: 0.04,
  spread: 0.7,
} as const;

/** Generic transient HUD notice timing (Plan #8b generalised the bait notice into
 *  a shared channel). */
export const NOTICE = {
  /** How long a tracking teaching-hint lingers, seconds (a touch longer than a
   *  bait blip — it's a sentence to read). */
  trackSec: 2.4,
  /** A notice stays fully readable and fades only in this last part of its time, seconds. */
  fadeSec: 0.6,
  /** How long the reason for a miss lingers, seconds. */
  missSec: 3,
} as const;

/** What the player reads after a miss: the one thing that would have helped most. */
export const MISS_HINT = {
  running: 'It was running. Sneak up more slowly.',
  soon: 'Too soon. Hold still until the ring is full.',
  bait: 'So close. The food it likes would help.',
  luck: 'So close. Try again.',
} as const;

/** Field Researcher rank — a SOFT gate (missions are the hard gate, §5.5).
 *  Total rank points = mission rewards + a bonus per species found. */
export const RANK = {
  /** Rank points granted per species found (journal completion feeds rank). */
  perSpeciesFound: 8,
} as const;

/**
 * Economy currency (§12 slice 1a) — credits earned from skill + knowledge, SEPARATE
 * from rank. Knowledge/research milestones deliberately out-earn repeat catches (the
 * §14.3 anti-grind ratio): a discovery is worth more than re-catching what you know.
 * Starting values — real tuning lands in 1b against shop prices. NOT spendable on
 * anything until the shop (1b); credits buy lateral enrichment, never catch power.
 */
export const CREDITS = {
  /** Per catch — skill reward; modest so repeat-catching isn't a farm. */
  perCatch: 3,
  /** Per NEW species (first catch / first dex entry) — the discovery bonus. */
  perNewSpecies: 10,
  /** Per biome whose journal is COMPLETED by the catch — a research milestone. */
  perBiomeComplete: 25,
  /** HUD readout glyph (zero-asset). */
  glyph: '✦',
} as const;

/**
 * The Field Supply (§12 slice 1b) — spend credits on EXTRA baseline-bait quantity.
 * Pure top-up: buying routes through addBait (caps at BAIT.maxCount) — never a
 * catch-rate or lure-param change (that's 1c). Free baseline (the catch-replenish
 * loop) is untouched; the shop is enrichment. Price + the 1a earn-rates are the
 * lever pair tuned by feel. One flat price for every bait type (none is "premium").
 */
export const SHOP = {
  /** Credits per purchase. */
  baitPrice: 2,
  /** Bait added per purchase (capped at BAIT.maxCount by addBait). */
  buyQuantity: 1,
  title: 'Field Supply',
  /** Naturalist framing line. */
  blurb: 'Top up your bait between catches — stock the pack for the trail ahead.',
  glyph: '🎒',
  /** Button-state copy when a bait type is already at the cap. */
  fullLabel: 'Full',
  /** Nets & Gear slice A — the durable-net section. */
  netsHeader: 'Your Nets',
  /** Badge on the currently-equipped net. */
  equippedLabel: 'Equipped',
  /** Button on an owned-but-not-active net. */
  equipLabel: 'Equip',
} as const;

export interface RankDef {
  name: string;
  /** Minimum total rank points to hold this rank. */
  minPoints: number;
}

/** Rank ladder, ascending. The current rank is the highest whose minPoints the
 *  player's total meets. */
export const RANKS: readonly RankDef[] = [
  { name: 'Novice', minPoints: 0 },
  { name: 'Field Hand', minPoints: 30 },
  { name: 'Naturalist', minPoints: 70 },
  { name: 'Field Researcher', minPoints: 120 },
];

/** The win screen copy (§4.3 capstone — the through-line's summit; Plan #10). The tone is the
 *  census voice arrived: a living world come to know + flourishing — warm, quiet, no high-score. */
export const WIN = {
  // §4.3 CAPSTONE — the through-line arrived: the census's biome `known · flourishing` read, scaled to
  // the WHOLE WORLD, at the win. The lead line IS the statement; the living world (revealed behind it)
  // does the rest. ⚠️ Implied/minimal — NEVER "you saved/restored the world" (the flourishing is the
  // world's own; the knowing is yours — parallel facts, never causal). The scorecard (count/regions/
  // rank/"complete"/"full") is dropped: it was the collection residue this reframe retires. "and it
  // flourishes" is HONEST, not asserted — worldThriving() at a real completion lands in the
  // `flourishing` band (pinned).
  /** The whole statement, one breath (V1, line A — Craig's pick). */
  lead: 'The world is known, and it flourishes.',
  // ── Device-dial alternates (trivial swaps — Craig picks the cadence/level in situ): ──
  // Line B (two-beat) → render these two instead of `lead`:
  //   'The world is known.'  /  'And it flourishes.'
  // V2 (+ one census-voice record line, if V1 feels too bare) → add below the lead:
  //   'Every creature recorded; every place, come to know.'
  /** The free-roam invitation: an OPTION, never a pressure; progress never resets. (Unchanged.) */
  freeRoam: 'The wild keeps turning. Roam on whenever you like — nothing here ever resets.',
} as const;

// ===========================================================================
// Onboarding + start screen (Plan #11)
// ===========================================================================

/** The warm title / start splash. Zero-asset, NOT a lore wall. */
export const START_SCREEN = {
  title: 'Wild Trails',
  tagline: 'Wander the wild, track its creatures, and fill your field guide.',
  start: 'Start',
  continue: 'Continue',
  skip: 'Skip tutorial',
  /** One line under the tagline when this page cannot keep the journal. */
  storageBlocked:
    "This browser is not saving your journal, so today's finds will be gone when you close the page.",
  /** One line under the tagline when a newer build's journal is stored. */
  storageNewer:
    'Your journal was saved by a newer version of the game. Reload the page to see it. Nothing here replaces it.',
} as const;

/**
 * First-session contextual onboarding (Plan #11). ONE mechanic at a time, each
 * prompt triggered by the player's situation, taught by DOING in the Meadow — the
 * prompts GUIDE, they never gate play. Each kind of player reads only the controls
 * they have (onboardingPrompt in game/Onboarding.ts picks). Bait is handled by the existing demand-driven
 * baitHint (not duplicated here). Reward (journal) fires before direction (missions).
 */
export const ONBOARDING = {
  /** Intent-magnitude threshold for "the player has moved" (dead-zone filter). */
  moveThreshold: 0.01,
  /** How long each prompt shows, seconds (a touch longer than a bait blip — it's
   *  teaching). Also the linger before the journal -> missions beat advances. */
  beatSec: 4,
  prompts: {
    move: 'Walk with WASD or the arrow keys.',
    approach: 'Animals run from a rush. Hold Shift to sneak up.',
    catch: 'Hold still. When the ring is full, press Space.',
    journal: 'Caught one! Press J to read about it.',
    missions: 'Press M to see what to do next.',
  },
  /** The same steps for a player who touches the screen. */
  touchPrompts: {
    move: 'Drag anywhere to walk.',
    approach: 'Animals run from a rush. Drag a little to sneak.',
    catch: 'Hold still. When the ring is full, tap CATCH.',
    journal: 'Caught one! Tap the book to read about it.',
    missions: 'Tap the flag to see what to do next.',
  },
} as const;

/** Buttons (see press.ts). A click this soon after the finger or mouse button lifts is the end of a tap that the button
 *  has already answered. Browsers send it within about 300 ms. */
export const PRESS = {
  clickAfterTapMs: 500,
} as const;

/** How sharp the picture is drawn (see rendering/sharpness.ts). A phone that cannot keep up draws fewer pixels. */
export const SHARPNESS = {
  /** Seconds of play that one look at the frame times covers. */
  windowSec: 4,
  /** A window whose median frame is longer than this (seconds) is slow: about 41 frames a second. */
  slowSec: 0.024,
  /** A frame longer than this (seconds) is a hidden tab or a pause, and is left out. */
  ignoreSec: 0.25,
  /** The shares of full sharpness, from sharpest to softest. */
  steps: [1, 0.8, 0.65, 0.5],
  /** Room for the frames of one window (a full four seconds at 1000 frames a second); beyond it the oldest are overwritten. */
  maxFrames: 4096,
} as const;

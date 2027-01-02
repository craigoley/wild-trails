/**
 * §HUD catch-target (ii) — the PLAY-SCREEN chip's tracked-target selection + the near-player scan. PURE,
 * Node-testable. ⚠️ DISPLAY-ONLY + session-only: the tracked override lives in memory at the boundary
 * (no schema bump, no persistence — re-computed each load); these are the pure resolvers it uses. No
 * `three` here — the chip render is src/rendering; this is the data half (reuses slice (i)'s targetFor).
 */

import { BIOME_ORDER, MISSIONS, MISSION_ORDER, SPECIES, SPECIES_ORDER, type BiomeId, type DayPhase, type SpeciesId } from '../utils/constants';
import { isFound, type Journal } from '../state/Journal';
import type { Animal } from './Animal';
import { speciesForChallenge, targetWhereWhen, type TargetWhereWhen } from './catchTarget';
import { isActiveAt } from './Species';

const DAY_PHASES: readonly DayPhase[] = ['dawn', 'day', 'dusk', 'night'];
const whereWhenScratch: TargetWhereWhen = { where: null, when: null };

/** Is a mission a live, trackable goal — incomplete AND a progression (non-standalone) mission? */
function isTrackable(id: string, journal: Journal): boolean {
  return !journal.missions[id]?.completed && !MISSIONS[id]?.standalone;
}

/**
 * Pick the local progression mission with the shortest wait. The first in mission order wins ties
 * and is the default when the phase is omitted. When the biome has none left, pick the unfinished
 * progression mission with the highest progress ratio, or null if all are done.
 */
export function defaultTrackedMission(journal: Journal, biome: BiomeId, phase?: DayPhase): string | null {
  let local: string | null = null;
  let shortestWait = DAY_PHASES.length;
  let fallback: string | null = null;
  let bestRatio = -1;
  for (const id of MISSION_ORDER) {
    if (!isTrackable(id, journal)) continue;
    const requirement = MISSIONS[id].requirement;
    if (SPECIES[speciesForChallenge(requirement)].biome === biome) {
      if (phase === undefined) return id;
      const when = targetWhereWhen(id, biome, phase, whereWhenScratch)?.when;
      if (!when) return id; // The first mission available now already wins.
      const wait = (DAY_PHASES.indexOf(when) - DAY_PHASES.indexOf(phase) + DAY_PHASES.length) % DAY_PHASES.length;
      if (wait < shortestWait) {
        shortestWait = wait;
        local = id;
      }
      continue;
    }
    const count = requirement.count;
    const ratio = count > 0 ? Math.min(journal.missions[id]?.progress ?? 0, count) / count : 0;
    if (ratio > bestRatio) {
      bestRatio = ratio;
      fallback = id;
    }
  }
  return local ?? fallback;
}

/**
 * The mission the chip tracks: the session OVERRIDE (a tap-to-track choice) while it's still active, else
 * the auto default. Pure — the override is held in memory by the boundary (no schema bump).
 */
export function resolveTracked(override: string | null, journal: Journal, biome: BiomeId, phase?: DayPhase): string | null {
  if (override && MISSIONS[override] && !journal.missions[override]?.completed) return override;
  return defaultTrackedMission(journal, biome, phase);
}

/** Where to look for an animal missing from the journal, when no mission is on the chip. */
export interface NewAnimalTarget extends TargetWhereWhen {
  /** The land to look in. */
  land: BiomeId;
  /** Animals of `land` already recorded, and all of its animals. */
  found: number;
  total: number;
}

/** Does `land` have a set (non-standalone) mission, done or not? */
function hasSetMission(land: BiomeId): boolean {
  for (const id of MISSION_ORDER) {
    const def = MISSIONS[id];
    if (!def.standalone && SPECIES[speciesForChallenge(def.requirement)].biome === land) return true;
  }
  return false;
}

/** Does `land` have an animal not yet recorded in the journal? */
function hasMissingAnimal(journal: Journal, land: BiomeId): boolean {
  for (const id of SPECIES_ORDER) if (SPECIES[id].biome === land && !isFound(journal, id)) return true;
  return false;
}

/**
 * With no mission to show, the land whose missing animals the chip points to (display-only, pure, alloc-free —
 * fills and returns the reused `out`), or null when the chip keeps what it shows today:
 *  - a mission the player chose with Track and has not finished always wins (null);
 *  - the current land, when it has a missing animal and either no set mission of its own or none left anywhere;
 *  - else, once no set mission is left and this land is recorded, the first open land with a missing animal.
 * `when` is null while a missing animal of the land is out at `phase`, else the hour of the soonest one.
 */
export function newAnimalTarget(
  override: string | null,
  journal: Journal,
  biome: BiomeId,
  phase: DayPhase,
  out: NewAnimalTarget,
): NewAnimalTarget | null {
  if (override && MISSIONS[override] && !journal.missions[override]?.completed) return null;
  let land: BiomeId | null = null;
  if (hasMissingAnimal(journal, biome)) {
    if (!hasSetMission(biome) || defaultTrackedMission(journal, biome, phase) === null) land = biome;
  } else if (defaultTrackedMission(journal, biome, phase) === null) {
    for (const b of BIOME_ORDER) {
      if ((b === 'meadow' || journal.unlockedBiomes.includes(b)) && hasMissingAnimal(journal, b)) {
        land = b;
        break;
      }
    }
  }
  if (land === null) return null;
  let found = 0;
  let total = 0;
  let outNow = false;
  let soonest: DayPhase | null = null;
  let shortestWait = DAY_PHASES.length;
  const here = DAY_PHASES.indexOf(phase);
  for (const id of SPECIES_ORDER) {
    const def = SPECIES[id];
    if (def.biome !== land) continue;
    total++;
    if (isFound(journal, id)) {
      found++;
      continue;
    }
    if (isActiveAt(def.activityWindow, phase)) {
      outNow = true;
    } else if (def.activityWindow !== 'any') {
      const wait = (DAY_PHASES.indexOf(def.activityWindow) - here + DAY_PHASES.length) % DAY_PHASES.length;
      if (wait < shortestWait) {
        shortestWait = wait;
        soonest = def.activityWindow;
      }
    }
  }
  out.land = land;
  out.found = found;
  out.total = total;
  out.where = land === biome ? null : land;
  out.when = outNow ? null : soonest;
  return out;
}

/**
 * ⚠️ Is an active instance of `species` within `radius` of (px, py)? A simple distance scan over the
 * BOUNDED animal pool — NO allocation (scalars only, squared distance, no sqrt). Drives the chip's
 * gentle near-player pulse ("oh, there it is"). Reads the pool; never mutates.
 */
export function isTargetNear(animals: readonly Animal[], species: SpeciesId, px: number, py: number, radius: number): boolean {
  const r2 = radius * radius;
  for (const a of animals) {
    if (!a.active || a.species !== species) continue;
    const dx = a.x - px;
    const dy = a.y - py;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

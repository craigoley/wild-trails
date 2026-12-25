/**
 * PURE presentation grouping for the Mission panel (no DOM/three — like
 * missionBanners.ts / timeOfDayDisplay.ts, so it's unit-testable). Splits the
 * existing missions into Active (incomplete) vs Completed by their journal
 * completed-state, preserving MISSION_ORDER. No game logic, no state mutation.
 */

import { BIOMES, MISSIONS, MISSION_ORDER, type BiomeId } from '../utils/constants';
import type { Journal } from '../state/Journal';
import { unlockLines, type UnlockLine } from './unlockLines';

export interface MissionGroups {
  /** Incomplete missions, in MISSION_ORDER — "what you can do now". */
  active: string[];
  /** Completed missions, in MISSION_ORDER — the done pile. */
  completed: string[];
}

/** Split missions into active/completed by `journal.missions[id].completed`,
 *  keeping MISSION_ORDER. Every mission appears in exactly one group — standalone
 *  (track-badger) and gating missions alike (standalone-ness affects the unlock
 *  gate, not whether the mission is shown). */
export function groupMissions(journal: Journal): MissionGroups {
  const active: string[] = [];
  const completed: string[] = [];
  for (const id of MISSION_ORDER) {
    if (journal.missions[id]?.completed) completed.push(id);
    else active.push(id);
  }
  return { active, completed };
}

/** Is a land open to the player — the Meadow from the start, any other once the journal holds its unlock. */
export function isLandOpen(journal: Journal, biome: BiomeId): boolean {
  return BIOMES[biome].unlocked || journal.unlockedBiomes.includes(biome);
}

/** Split mission ids by whether their land is open: `now` is what the player can do where they can
 *  already go, `later` is the missions of lands not reached yet. Keeps the order of `ids`; every id
 *  lands in exactly one part. */
export function splitByOpenLand(
  journal: Journal,
  ids: readonly string[],
): { now: string[]; later: string[] } {
  const now: string[] = [];
  const later: string[] = [];
  for (const id of ids) {
    if (isLandOpen(journal, MISSIONS[id].biome)) now.push(id);
    else later.push(id);
  }
  return { now, later };
}

/** Split the unlock lines that lead onward (`unlocks !== null`) into the next steps (`now`: the set's land
 *  is open and the onward land is not reached yet) and the rest (`later`: paths already walked, and sets
 *  of lands not yet reached). Keeps the order of unlockLines; every line lands in exactly one part. */
export function nextStepLines(
  lines: readonly UnlockLine[],
  journal: Journal,
): { now: UnlockLine[]; later: UnlockLine[] } {
  const now: UnlockLine[] = [];
  const later: UnlockLine[] = [];
  for (const l of lines) {
    if (l.unlocks === null) continue;
    if (isLandOpen(journal, l.setBiome) && !l.alreadyUnlocked) now.push(l);
    else later.push(l);
  }
  return { now, later };
}

/** The onward unlock lines of a journal, split into next steps and later — the panel's one call. */
export function splitUnlockLines(journal: Journal): { now: UnlockLine[]; later: UnlockLine[] } {
  return nextStepLines(unlockLines(journal), journal);
}

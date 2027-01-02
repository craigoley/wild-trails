/**
 * §HUD catch-target — PURE, Node-testable. Maps a challenge (a mission requirement or a research
 * project) to the SPECIES the player should be looking for + the progress, so the HUD can show a
 * portrait + a count ("Catch the hedgehog · 0/3"). ⚠️ DISPLAY-ONLY: this reads existing mission/research
 * state; it never touches catching (no spawn/catch change). No `three` here — the thumbnail RENDER lives
 * in src/rendering; this is the pure data half.
 *
 * Three of the five catch-style kinds name a SPECIES directly; the biome/phase kinds resolve to a
 * REPRESENTATIVE — the biome's SIGNATURE species (its first in SPECIES_ORDER, the pedagogical primary)
 * or the first species active in the phase. So every challenge maps to one displayable species.
 */

import {
  BIOMES,
  MISSIONS,
  RESEARCH_PROJECTS,
  SPECIES,
  SPECIES_ORDER,
  TARGET_CHIP,
  type BiomeId,
  type DayPhase,
  type SpeciesId,
} from '../utils/constants';
import type { Journal } from '../state/Journal';
import { isActiveAt } from './Species';

/** The biome's SIGNATURE species — the first of that biome in SPECIES_ORDER (the pedagogical primary). */
export function signatureSpecies(biome: BiomeId): SpeciesId {
  for (const id of SPECIES_ORDER) if (SPECIES[id].biome === biome) return id;
  return SPECIES_ORDER[0]; // guard — never hit (every biome has species)
}

/** The phase's representative species — PREFER a specialist active exactly in that phase (a dusk
 *  challenge should portray a dusk animal), falling back to the first any-window species. */
export function phaseSpecies(phase: DayPhase): SpeciesId {
  for (const id of SPECIES_ORDER) if (SPECIES[id].activityWindow === phase) return id; // a specialist
  for (const id of SPECIES_ORDER) if (SPECIES[id].activityWindow === 'any') return id; // else any-window
  return SPECIES_ORDER[0];
}

/** A catch-style requirement or research activity (the discriminated shapes both unions share). */
export type CatchChallenge =
  | { kind: 'catch-species' | 'track-and-catch' | 'research'; species: SpeciesId }
  | { kind: 'catch-in-biome'; biome: BiomeId }
  | { kind: 'catch-in-timephase' | 'catch-in-phase'; phase: DayPhase };

/** Resolve any catch-style challenge to the species to PORTRAY. Species-kinds → their species; the
 *  biome/phase kinds → the representative. Exhaustive over both the mission + research unions. */
export function speciesForChallenge(req: CatchChallenge): SpeciesId {
  switch (req.kind) {
    case 'catch-species':
    case 'track-and-catch':
    case 'research':
      return req.species;
    case 'catch-in-biome':
      return signatureSpecies(req.biome);
    case 'catch-in-timephase':
    case 'catch-in-phase':
      return phaseSpecies(req.phase);
  }
}

/** What the HUD shows for a target: the species + the live progress. */
export interface CatchTarget {
  species: SpeciesId;
  progress: number;
  count: number;
  /** True when ANY animal counts for the mission (a land or a time-of-day mission): `species` is then only a
   *  stand-in to draw, and the chip must not name it. Absent/false for a mission that needs one species. */
  anyAnimal?: boolean;
  /** True for the "New animal" chip (no mission set; an animal is missing from the journal): `progress`/`count` are
   *  then the land's recorded/total animals, and `species` is only a stand-in that must never be shown. */
  newAnimal?: boolean;
}

/** Whether a requirement counts any animal (rather than one species) — the land and time-of-day kinds. */
function countsAnyAnimal(req: CatchChallenge): boolean {
  return req.kind === 'catch-in-biome' || req.kind === 'catch-in-timephase';
}

/** The chip's name for a target: "Any animal" when any animal counts, else the species' display name. */
export function chipName(target: CatchTarget): string {
  if (target.newAnimal) return TARGET_CHIP.newAnimal;
  return target.anyAnimal ? TARGET_CHIP.anyAnimal : SPECIES[target.species].displayName;
}

/** Would catching `speciesId`, in `biome` at `phase`, count for the mission? Agrees with meets() in
 *  src/game/Missions.ts: a land mission counts any animal caught in that land, a time-of-day mission any animal
 *  at that time in any land; every other kind counts exactly the species targetForMission portrays. Pure and
 *  alloc-free (the frame loop calls it per animal); false for an unknown id. Display-only. */
export function catchCountsNow(missionId: string, speciesId: SpeciesId, biome: BiomeId, phase: DayPhase): boolean {
  const def = MISSIONS[missionId];
  if (!def) return false;
  const req = def.requirement;
  switch (req.kind) {
    case 'catch-in-biome':
      return biome === req.biome;
    case 'catch-in-timephase':
      return phase === req.phase;
    default:
      return speciesId === speciesForChallenge(req);
  }
}

/** The catch target for a MISSION (the "Catch the hedgehog · 0/3" challenge), or null if unknown.
 *  ⚠️ Pass `out` to REUSE one object per frame (the render-loop caller) — no per-frame allocation; the
 *  panel callers (not per-frame) omit it and get a fresh object. */
export function targetForMission(missionId: string, journal: Journal, out?: CatchTarget): CatchTarget | null {
  const def = MISSIONS[missionId];
  if (!def) return null;
  const species = speciesForChallenge(def.requirement);
  const progress = journal.missions[missionId]?.progress ?? 0;
  const count = def.requirement.count;
  const anyAnimal = countsAnyAnimal(def.requirement);
  if (out) {
    out.species = species;
    out.progress = progress;
    out.count = count;
    out.anyAnimal = anyAnimal;
    out.newAnimal = false;
    return out;
  }
  return { species, progress, count, anyAnimal };
}

/** The species to PORTRAY for a RESEARCH project: its named mastery challenge's species (e.g. "The
 *  Cone-Hoarder" → the red squirrel) when present, else the activity's representative. Null if unknown. */
export function speciesForResearch(projectId: string): SpeciesId | null {
  const p = RESEARCH_PROJECTS[projectId];
  if (!p) return null;
  if (p.knowledgeRequirement) {
    const m = MISSIONS[p.knowledgeRequirement];
    if (m) return speciesForChallenge(m.requirement);
  }
  return speciesForChallenge(p.activityRequirement);
}

/** Where to go and when to look for the tracked target; each null when the player is already right. */
export interface TargetWhereWhen {
  where: BiomeId | null;
  when: DayPhase | null;
}

/** The time to name for an animal with `window` (or an explicit required `phase`), or null when it is out now. */
function whenToLook(required: DayPhase | undefined, window: DayPhase | 'any', phase: DayPhase): DayPhase | null {
  const t = required ?? window;
  if (t === 'any') return null;
  return isActiveAt(t, phase) ? null : t;
}

/** Which land to go to and when to look, for a MISSION's target — read from the requirement itself (a
 *  time-of-day mission counts any land; a land mission counts any animal there), not the portrayed species
 *  alone. ⚠️ Pass `out` to REUSE one object per frame — no per-frame allocation. Null for an unknown id.
 *  Display-only: it reads mission defs, the current biome and the day phase, nothing else. */
export function targetWhereWhen(
  missionId: string,
  biome: BiomeId,
  phase: DayPhase,
  out: TargetWhereWhen,
): TargetWhereWhen | null {
  const def = MISSIONS[missionId];
  if (!def) return null;
  const req = def.requirement;
  let where: BiomeId | null = null;
  let when: DayPhase | null = null;
  switch (req.kind) {
    case 'catch-species':
    case 'track-and-catch':
    case 'research': {
      const sp = SPECIES[req.species];
      where = sp.biome === biome ? null : sp.biome;
      when = whenToLook(req.kind === 'research' ? req.phase : undefined, sp.activityWindow, phase);
      break;
    }
    case 'catch-in-biome':
      where = req.biome === biome ? null : req.biome;
      break;
    case 'catch-in-timephase':
      when = req.phase === phase ? null : req.phase;
      break;
  }
  out.where = where;
  out.when = when;
  return out;
}

/** The chip's third line ("Woodland · out at night", "Wetland", "out at dusk"), or '' when there is nothing to add. */
export function whereWhenLine(ww: TargetWhereWhen | null): string {
  if (!ww) return '';
  const land = ww.where ? BIOMES[ww.where].displayName : '';
  const time = ww.when ? TARGET_CHIP.when[ww.when] : '';
  return land && time ? land + TARGET_CHIP.separator + time : land || time;
}

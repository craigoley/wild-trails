import { describe, expect, it } from 'vitest';
import { defaultTrackedMission, resolveTracked, isTargetNear, newAnimalTarget, type NewAnimalTarget } from '../trackedTarget';
import { speciesForChallenge } from '../catchTarget';
import { evaluateCatch } from '../Missions';
import { createJournal, type Journal } from '../../state/Journal';
import { BIOME_ORDER, MISSIONS, MISSION_ORDER, SPECIES, SPECIES_ORDER, type BiomeId, type SpeciesId } from '../../utils/constants';
import type { Animal } from '../Animal';

/**
 * §HUD catch-target (ii) — the play-screen chip's tracked-target selection + the near-player scan. PURE,
 * session-only (no schema bump). These pin: the auto default (the current biome's goal), the tap-to-track
 * override, and the near-pulse predicate (over the bounded animal pool, no alloc). Display-only — the
 * resolvers read mission state + game.animals; they never change catching. The FEEL is Craig's gate.
 */

const animal = (over: Partial<Animal>): Animal => ({ active: true, species: 'hedgehog', x: 0, y: 0, ...over }) as Animal;

describe('defaultTrackedMission — the auto pick (the current biome’s goal)', () => {
  it('picks an active, incomplete mission whose target is in the CURRENT biome', () => {
    const id = defaultTrackedMission(createJournal(), 'meadow');
    expect(id).not.toBeNull();
    expect(MISSIONS[id!].standalone ?? false).toBe(false); // a progression goal, not a standalone challenge
    expect(SPECIES[speciesForChallenge(MISSIONS[id!].requirement)].biome).toBe('meadow'); // the biome preference held
  });

  it('falls back to a sensible default when the biome has none', () => {
    const id = defaultTrackedMission(createJournal(), 'cave'); // no active cave goal early on
    expect(id).not.toBeNull(); // still a sensible default (an active progression mission)
  });

  it('⚠️ P4: the fallback is the NEAREST-to-complete goal, not the first in order', () => {
    const j = createJournal();
    // The trackable (incomplete, progression) missions, in order — none of which target 'cave'.
    const trackable = MISSION_ORDER.filter(
      (id) => !MISSIONS[id].standalone && SPECIES[speciesForChallenge(MISSIONS[id].requirement)].biome !== 'cave',
    );
    expect(trackable.length).toBeGreaterThan(1);
    // Push a LATER mission to the most progress (ratio 1.0, still incomplete); the first stays at 0.
    const target = trackable[trackable.length - 1];
    j.missions[target] = { progress: MISSIONS[target].requirement.count, completed: false };
    // The chip should point at the one you're closest to finishing — not trackable[0].
    expect(defaultTrackedMission(j, 'cave')).toBe(target);
    expect(target).not.toBe(trackable[0]); // and it genuinely beat the first-in-order pick
  });

  it('⚠️ P4: a current-biome goal still wins over a near-complete elsewhere (biome preference first)', () => {
    const j = createJournal();
    // Make some non-meadow goal nearly complete...
    const elsewhere = MISSION_ORDER.find(
      (id) => !MISSIONS[id].standalone && SPECIES[speciesForChallenge(MISSIONS[id].requirement)].biome !== 'meadow',
    )!;
    j.missions[elsewhere] = { progress: MISSIONS[elsewhere].requirement.count - 1, completed: false };
    // ...the meadow default still wins (the biome preference precedes the nearest-complete fallback).
    const id = defaultTrackedMission(j, 'meadow')!;
    expect(SPECIES[speciesForChallenge(MISSIONS[id].requirement)].biome).toBe('meadow');
  });

  it('returns null when nothing is left (all goals complete)', () => {
    const j = createJournal();
    for (const id of Object.keys(MISSIONS)) j.missions[id] = { progress: 0, completed: true };
    expect(defaultTrackedMission(j, 'meadow')).toBeNull();
  });
});

describe('resolveTracked — the session override, else the default', () => {
  it('honours a valid, still-active override', () => {
    const j = createJournal();
    const override = defaultTrackedMission(j, 'woodland'); // any real active mission
    expect(resolveTracked(override, j, 'meadow')).toBe(override); // the override wins over the meadow default
  });

  it('ignores a completed / unknown override → the default', () => {
    const j = createJournal();
    const def = defaultTrackedMission(j, 'meadow');
    expect(resolveTracked('not-a-mission', j, 'meadow')).toBe(def);
    const done = def!;
    j.missions[done] = { progress: 0, completed: true };
    expect(resolveTracked(done, j, 'meadow')).not.toBe(done); // a completed override is dropped
  });
});

describe('WILDTRAILS-T45 the automatic pick follows the clock', () => {
  const phases = ['dawn', 'day', 'dusk', 'night'] as const;

  function meadowAfterSurvey() {
    const journal = createJournal();
    for (let i = 0; i < MISSIONS['meadow-survey'].requirement.count; i++) {
      evaluateCatch(journal, { species: 'fieldmouse', biome: 'meadow', phase: 'day' });
    }
    return journal;
  }

  it('WILDTRAILS-T45 at dusk the chip picks the dusk mission', () => {
    const journal = meadowAfterSurvey();
    expect(resolveTracked(null, journal, 'meadow', 'dusk')).toBe('meadow-dusk');
    expect(resolveTracked(null, journal, 'meadow', 'dawn')).toBe('meadow-dawn');
    expect(resolveTracked(null, journal, 'meadow')).toBe('meadow-dawn');
  });

  it('WILDTRAILS-T45 when none can be done now the chip picks the one due soonest', () => {
    const journal = meadowAfterSurvey();
    expect(resolveTracked(null, journal, 'meadow', 'day')).toBe('meadow-dusk');
    expect(resolveTracked(null, journal, 'meadow', 'night')).toBe('meadow-dawn');
  });

  it('keeps Meadow Survey first when several missions are available now', () => {
    const journal = createJournal();
    expect(defaultTrackedMission(journal, 'meadow', 'dawn')).toBe('meadow-survey');
    expect(defaultTrackedMission(journal, 'meadow', 'dusk')).toBe('meadow-survey');
  });

  it('WILDTRAILS-T45 a tapped mission stays at every hour', () => {
    const journal = meadowAfterSurvey();
    for (const phase of phases) {
      expect(resolveTracked('meadow-dawn', journal, 'meadow', phase)).toBe('meadow-dawn');
    }
    for (let i = 0; i < MISSIONS['meadow-dawn'].requirement.count; i++) {
      evaluateCatch(journal, { species: 'fieldmouse', biome: 'meadow', phase: 'dawn' });
    }
    expect(resolveTracked('meadow-dawn', journal, 'meadow', 'dusk')).toBe('meadow-dusk');
  });

  it('WILDTRAILS-T45 a land with no mission left still falls back to the nearest to done', () => {
    const journal = meadowAfterSurvey();
    for (const phase of ['dawn', 'dusk'] as const) {
      for (let i = 0; i < MISSIONS[`meadow-${phase}`].requirement.count; i++) {
        evaluateCatch(journal, { species: 'fieldmouse', biome: 'meadow', phase });
      }
    }
    evaluateCatch(journal, { species: 'yellowhammer', biome: 'hedgerow', phase: 'day' });
    for (const phase of phases) {
      expect(resolveTracked(null, journal, 'meadow', phase)).toBe('hedgerow-survey');
    }
  });
});

describe('WILDTRAILS-T51 with no mission set the chip points to animals missing from the journal', () => {
  const phases = ['dawn', 'day', 'dusk', 'night'] as const;
  const scratch = (): NewAnimalTarget => ({ land: 'meadow', found: 0, total: 0, where: null, when: null });
  const speciesOf = (land: BiomeId): SpeciesId[] => SPECIES_ORDER.filter((id) => SPECIES[id].biome === land);
  const record = (journal: Journal, id: SpeciesId): void => {
    journal.species[id] = { caught: true, catchCount: 1, firstCaughtAt: 0 };
  };
  const recordAllBut = (journal: Journal, land: BiomeId, missing: SpeciesId[]): void => {
    for (const id of speciesOf(land)) if (!missing.includes(id)) record(journal, id);
  };
  const finishSetMissions = (journal: Journal): void => {
    for (const id of MISSION_ORDER) if (!MISSIONS[id].standalone) journal.missions[id] = { progress: 0, completed: true };
  };

  it('WILDTRAILS-T51 with the set missions done the chip points to an animal missing here', () => {
    const journal = createJournal();
    finishSetMissions(journal);
    record(journal, 'ptarmigan');
    const gap = newAnimalTarget(null, journal, 'highlands', 'day', scratch());
    expect(gap).not.toBeNull();
    expect(gap!.land).toBe('highlands');
    expect(gap!.found).toBe(1);
    expect(gap!.total).toBe(3);
    expect(gap!.where).toBeNull(); // no other land is named
  });

  it('WILDTRAILS-T51 a land with no set of its own shows its own missing animals', () => {
    const journal = createJournal(); // the Wetland set is still open
    expect(defaultTrackedMission(journal, 'pineforest', 'day')).not.toBeNull();
    const gap = newAnimalTarget(null, journal, 'pineforest', 'day', scratch());
    expect(gap).not.toBeNull();
    expect(gap!.land).toBe('pineforest');
    expect(gap!.found).toBe(0);
    expect(gap!.total).toBe(speciesOf('pineforest').length);
    expect(gap!.where).toBeNull();
  });

  it('WILDTRAILS-T51 the target says when a missing animal is out', () => {
    const journal = createJournal();
    finishSetMissions(journal);
    recordAllBut(journal, 'highlands', ['mountainhare']); // a dusk animal
    for (const phase of phases) {
      const gap = newAnimalTarget(null, journal, 'highlands', phase, scratch());
      expect(gap!.when, phase).toBe(phase === 'dusk' ? null : 'dusk'); // going round: night waits the longest
    }
    const both = createJournal();
    finishSetMissions(both);
    recordAllBut(both, 'highlands', ['mountainhare', 'ptarmigan']); // a dusk animal and a day animal
    expect(newAnimalTarget(null, both, 'highlands', 'day', scratch())!.when).toBeNull(); // one is out now
    expect(newAnimalTarget(null, both, 'highlands', 'dusk', scratch())!.when).toBeNull();
    expect(newAnimalTarget(null, both, 'highlands', 'dawn', scratch())!.when).toBe('day'); // day comes before dusk
    expect(newAnimalTarget(null, both, 'highlands', 'night', scratch())!.when).toBe('day');
  });

  it('WILDTRAILS-T51 a recorded land sends the player to an open land with a gap', () => {
    const journal = createJournal();
    finishSetMissions(journal);
    for (const id of speciesOf('meadow')) record(journal, id);
    // Only the Meadow is open and it is recorded: nothing to point to.
    expect(newAnimalTarget(null, journal, 'meadow', 'day', scratch())).toBeNull();
    // A locked land never shows, however early it comes in BIOME_ORDER.
    journal.unlockedBiomes = ['highlands'];
    const gap = newAnimalTarget(null, journal, 'meadow', 'day', scratch());
    expect(gap!.land).toBe('highlands');
    expect(gap!.where).toBe('highlands');
    // The first open land in BIOME_ORDER wins.
    journal.unlockedBiomes = ['highlands', 'wetland'];
    expect(newAnimalTarget(null, journal, 'meadow', 'day', scratch())!.land).toBe('wetland');
    // Every open land recorded: null again.
    for (const id of [...speciesOf('wetland'), ...speciesOf('highlands')]) record(journal, id);
    expect(newAnimalTarget(null, journal, 'meadow', 'day', scratch())).toBeNull();
    expect(BIOME_ORDER.indexOf('wetland')).toBeLessThan(BIOME_ORDER.indexOf('highlands'));
  });

  it('WILDTRAILS-T51 a tapped mission keeps the chip', () => {
    const tapped = MISSION_ORDER.find((id) => MISSIONS[id].standalone)!;
    const journal = createJournal();
    finishSetMissions(journal);
    for (const land of BIOME_ORDER) {
      for (const phase of phases) {
        expect(newAnimalTarget(tapped, journal, land, phase, scratch()), `${land} ${phase}`).toBeNull();
      }
    }
    // Without the tap the same land does have a target, so the override is what holds it back.
    expect(newAnimalTarget(null, journal, 'pineforest', 'day', scratch())).not.toBeNull();
    // A finished mission no longer holds the chip.
    journal.missions[tapped] = { progress: 0, completed: true };
    expect(newAnimalTarget(tapped, journal, 'pineforest', 'day', scratch())).not.toBeNull();
  });

  it('WILDTRAILS-T51 an unfinished set mission keeps the chip', () => {
    const journal = createJournal();
    for (const phase of phases) {
      expect(newAnimalTarget(null, journal, 'meadow', phase, scratch()), phase).toBeNull();
      expect(resolveTracked(null, journal, 'meadow', phase), phase).toBe('meadow-survey');
    }
  });

  it("WILDTRAILS-T51 the next land's mission keeps the chip", () => {
    const journal = createJournal();
    for (const id of ['meadow-survey', 'meadow-dawn', 'meadow-dusk']) {
      const phase = id === 'meadow-dawn' ? 'dawn' : id === 'meadow-dusk' ? 'dusk' : 'day';
      for (let i = 0; i < MISSIONS[id].requirement.count; i++) {
        evaluateCatch(journal, { species: 'fieldmouse', biome: 'meadow', phase });
      }
    }
    evaluateCatch(journal, { species: 'yellowhammer', biome: 'hedgerow', phase: 'day' });
    for (const phase of phases) {
      expect(newAnimalTarget(null, journal, 'meadow', phase, scratch()), phase).toBeNull();
      expect(resolveTracked(null, journal, 'meadow', phase), phase).toBe('hedgerow-survey');
    }
  });
});

describe('isTargetNear — ⚠️ the near-pulse predicate (bounded scan, no alloc, no mutate)', () => {
  it('true when an ACTIVE instance of the species is within radius; false otherwise', () => {
    const animals = [
      animal({ species: 'hedgehog', x: 2, y: 1 }), // active hedgehog, near
      animal({ species: 'rabbit', x: 0, y: 0 }), // wrong species
      animal({ active: false, species: 'hedgehog', x: 0, y: 0 }), // inactive — ignored
    ];
    expect(isTargetNear(animals, 'hedgehog', 0, 0, 5)).toBe(true);
    expect(isTargetNear(animals, 'hedgehog', 100, 100, 5)).toBe(false); // too far
    expect(isTargetNear(animals, 'badger', 0, 0, 5)).toBe(false); // none present
    expect(isTargetNear([], 'hedgehog', 0, 0, 5)).toBe(false); // empty pool
  });

  it('uses the radius boundary (squared distance) correctly', () => {
    const animals = [animal({ x: 3, y: 4 })]; // distance 5 from origin
    expect(isTargetNear(animals, 'hedgehog', 0, 0, 5)).toBe(true); // exactly at the radius
    expect(isTargetNear(animals, 'hedgehog', 0, 0, 4.9)).toBe(false); // just outside
  });

  it('does not mutate the pool (a pure read)', () => {
    const animals = [animal({ x: 1, y: 1 })];
    const snapshot = JSON.stringify(animals);
    isTargetNear(animals, 'hedgehog', 0, 0, 5);
    expect(JSON.stringify(animals)).toBe(snapshot);
  });
});

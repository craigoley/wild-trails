import { describe, expect, it } from 'vitest';
import { groupMissions, isLandOpen, nextStepLines, splitByOpenLand } from '../missionGroups';
import { unlockLines } from '../unlockLines';
import { groupSpeciesByBiome } from '../journalGroups';
import { createJournal, recordCatch, foundCount } from '../../state/Journal';
import { BIOME_ORDER, MISSIONS, MISSION_ORDER, SPECIES_ORDER } from '../../utils/constants';

describe('groupMissions — Active vs Completed (pure)', () => {
  it('splits by completed-state, preserving MISSION_ORDER; every mission appears once', () => {
    const j = createJournal();
    j.missions['meadow-survey'] = { progress: 5, completed: true };
    j.missions['woodland-survey'] = { progress: 2, completed: false };
    const g = groupMissions(j);
    expect(g.completed).toContain('meadow-survey');
    expect(g.active).toContain('woodland-survey');
    // Every mission in exactly one group; nothing dropped or duplicated.
    expect(g.active.length + g.completed.length).toBe(MISSION_ORDER.length);
    expect([...g.active, ...g.completed].sort()).toEqual([...MISSION_ORDER].sort());
    // Order preserved within each group.
    expect(g.active).toEqual(MISSION_ORDER.filter((id) => g.active.includes(id)));
  });

  it('handles the standalone tracking mission like any other (shown in a group)', () => {
    const g = groupMissions(createJournal());
    expect([...g.active, ...g.completed]).toContain('track-badger');
  });

  it('a fresh journal -> all Active, Completed empty (the empty-section case)', () => {
    const g = groupMissions(createJournal());
    expect(g.completed).toEqual([]);
    expect(g.active).toEqual([...MISSION_ORDER]);
  });
});

describe('groupSpeciesByBiome — by biome in world order (pure)', () => {
  it('groups in BIOME_ORDER with correct per-biome found/total', () => {
    const j = createJournal();
    recordCatch(j, 'redsquirrel', 1);
    recordCatch(j, 'robin', 1); // 2 of the 4 woodland species
    const groups = groupSpeciesByBiome(j);
    expect(groups.map((g) => g.biome)).toEqual([...BIOME_ORDER]);

    const wood = groups.find((g) => g.biome === 'woodland')!;
    expect([wood.found, wood.total]).toEqual([2, 4]);
    const hi = groups.find((g) => g.biome === 'highlands')!;
    expect([hi.found, hi.total]).toEqual([0, 3]);
  });

  it('per-biome totals sum to the roster (13); found sums to foundCount', () => {
    const j = createJournal();
    recordCatch(j, 'fieldmouse', 1);
    recordCatch(j, 'mallard', 1);
    const groups = groupSpeciesByBiome(j);
    expect(groups.reduce((s, g) => s + g.total, 0)).toBe(SPECIES_ORDER.length); // 13
    expect(groups.reduce((s, g) => s + g.found, 0)).toBe(foundCount(j)); // 2
  });

  it('marks unlock state: Meadow always unlocked; un-earned biomes locked', () => {
    const groups = groupSpeciesByBiome(createJournal());
    expect(groups.find((g) => g.biome === 'meadow')!.unlocked).toBe(true);
    expect(groups.find((g) => g.biome === 'highlands')!.unlocked).toBe(false);
  });
});

describe('WILDTRAILS-T21 the missions panel opens on what to do now (pure)', () => {
  it('WILDTRAILS-T21 missions in lands not reached yet go to later', () => {
    const j = createJournal();
    expect(isLandOpen(j, 'meadow')).toBe(true);
    expect(isLandOpen(j, 'woodland')).toBe(false);
    const fresh = splitByOpenLand(j, MISSION_ORDER);
    expect(fresh.now.length).toBeGreaterThan(0);
    expect(fresh.now.every((id) => MISSIONS[id].biome === 'meadow')).toBe(true);
    expect(fresh.later.every((id) => MISSIONS[id].biome !== 'meadow')).toBe(true);
    expect(fresh.later).toContain('woodland-survey');
    // Order of the input is kept in both parts; nothing dropped or duplicated.
    expect(fresh.now).toEqual(MISSION_ORDER.filter((id) => fresh.now.includes(id)));
    expect(fresh.later).toEqual(MISSION_ORDER.filter((id) => fresh.later.includes(id)));
    expect(fresh.now.length + fresh.later.length).toBe(MISSION_ORDER.length);
    // A land opened in the journal moves its missions to now.
    j.unlockedBiomes = ['woodland'];
    const opened = splitByOpenLand(j, MISSION_ORDER);
    expect(opened.now).toContain('woodland-survey');
    expect(opened.later).not.toContain('woodland-survey');
  });

  it('WILDTRAILS-T21 only the next unlock steps stay in view', () => {
    const j = createJournal();
    const all = unlockLines(j).filter((l) => l.unlocks !== null);
    const fresh = nextStepLines(unlockLines(j), j);
    expect(fresh.now.length).toBeGreaterThan(0);
    expect(fresh.now.every((l) => l.setBiome === 'meadow' && !l.alreadyUnlocked)).toBe(true);
    expect(fresh.now.map((l) => l.unlocksName)).toContain('Woodland');
    expect(fresh.now.length + fresh.later.length).toBe(all.length);
    expect(fresh.later.every((l) => l.setBiome !== 'meadow')).toBe(true);
    // A walked path (Meadow -> Woodland) leaves now; the open Woodland set's steps join now.
    j.unlockedBiomes = ['woodland'];
    const walked = nextStepLines(unlockLines(j), j);
    expect(walked.now.some((l) => l.setBiome === 'meadow' && l.unlocks === 'woodland')).toBe(false);
    expect(walked.later.some((l) => l.setBiome === 'meadow' && l.unlocks === 'woodland')).toBe(true);
    expect(walked.now.every((l) => !l.alreadyUnlocked && l.unlocks !== null)).toBe(true);
    expect(walked.now.every((l) => isLandOpen(j, l.setBiome))).toBe(true);
  });
});

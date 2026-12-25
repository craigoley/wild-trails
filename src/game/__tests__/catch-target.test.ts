import { describe, expect, it } from 'vitest';
import {
  signatureSpecies,
  phaseSpecies,
  speciesForChallenge,
  targetForMission,
  speciesForResearch,
  targetWhereWhen,
  whereWhenLine,
  type CatchChallenge,
  type CatchTarget,
  type TargetWhereWhen,
} from '../catchTarget';
import { createJournal } from '../../state/Journal';
import {
  BIOMES,
  MISSIONS,
  MISSION_ORDER,
  SPECIES,
  SPECIES_ORDER,
  RESEARCH_PROJECTS,
  TARGET_CHIP,
  type BiomeId,
  type DayPhase,
  type SpeciesId,
} from '../../utils/constants';

/**
 * §HUD catch-target (i) — the PURE target resolver: every challenge → a displayable species + progress,
 * so the HUD can show "a portrait of WHAT to catch · 0/3". ⚠️ Display-only — reads existing mission/
 * research state, never touches catching. These pin the 5-kind mapping (3 name a species; biome/phase →
 * a representative) + the progress read. The thumbnail RENDER is device-validated (no WebGL in Node).
 */

describe('catchTarget — speciesForChallenge (the 5 kinds → a displayable species)', () => {
  it('the species-naming kinds return their own species', () => {
    expect(speciesForChallenge({ kind: 'catch-species', species: 'hedgehog' })).toBe('hedgehog');
    expect(speciesForChallenge({ kind: 'track-and-catch', species: 'badger' })).toBe('badger');
    expect(speciesForChallenge({ kind: 'research', species: 'redsquirrel' })).toBe('redsquirrel');
  });

  it('catch-in-biome → the biome SIGNATURE species (its first in SPECIES_ORDER)', () => {
    expect(speciesForChallenge({ kind: 'catch-in-biome', biome: 'meadow' })).toBe('fieldmouse');
    // and it's genuinely that biome's species:
    expect(SPECIES[signatureSpecies('woodland')].biome).toBe('woodland');
  });

  it('catch-in-timephase / catch-in-phase → a phase SPECIALIST (a dusk animal for a dusk challenge)', () => {
    const dusk = speciesForChallenge({ kind: 'catch-in-timephase', phase: 'dusk' });
    expect(SPECIES[dusk].activityWindow).toBe('dusk'); // a real dusk species, not the any-window mouse
    expect(speciesForChallenge({ kind: 'catch-in-phase', phase: 'night' })).toBe(phaseSpecies('night'));
  });

  it('⚠️ EVERY active mission resolves to a real species (every challenge is displayable)', () => {
    for (const id of MISSION_ORDER) {
      const s = speciesForChallenge(MISSIONS[id].requirement as CatchChallenge);
      expect(SPECIES_ORDER).toContain(s);
    }
  });
});

describe('catchTarget — targetForMission (species + live progress)', () => {
  it('reads the requirement count + the journal progress', () => {
    const id = MISSION_ORDER[0];
    const journal = createJournal();
    const t0 = targetForMission(id, journal)!;
    expect(t0.count).toBe(MISSIONS[id].requirement.count);
    expect(t0.progress).toBe(0);
    expect(SPECIES_ORDER).toContain(t0.species);

    journal.missions[id] = { progress: 2, completed: false };
    expect(targetForMission(id, journal)!.progress).toBe(2); // tracks the live progress
  });

  it('returns null for an unknown mission id', () => {
    expect(targetForMission('not-a-mission', createJournal())).toBeNull();
  });

  it('⚠️ reuses the `out` scratch when given (the no-per-frame-alloc contract for the render loop)', () => {
    const id = MISSION_ORDER[0];
    const journal = createJournal();
    const scratch: CatchTarget = { species: 'fieldmouse', progress: 0, count: 0 };
    const a = targetForMission(id, journal, scratch);
    const b = targetForMission(id, journal, scratch);
    expect(a).toBe(scratch); // filled the SAME object, not a new one
    expect(b).toBe(a); // every call reuses it → zero per-frame allocation
  });
});

describe('catchTarget — speciesForResearch (the named challenge’s species, else the activity rep)', () => {
  it('every research project resolves to a real species', () => {
    for (const id of Object.keys(RESEARCH_PROJECTS)) {
      const s = speciesForResearch(id);
      expect(s).not.toBeNull();
      expect(SPECIES_ORDER).toContain(s as SpeciesId);
    }
  });

  it('a knowledge-gated project portrays its mastery-challenge species', () => {
    // find a project with a knowledgeRequirement → it should portray that mission's species.
    const id = Object.keys(RESEARCH_PROJECTS).find((k) => RESEARCH_PROJECTS[k].knowledgeRequirement);
    if (id) {
      const km = RESEARCH_PROJECTS[id].knowledgeRequirement!;
      expect(speciesForResearch(id)).toBe(speciesForChallenge(MISSIONS[km].requirement as CatchChallenge));
    }
    expect(speciesForResearch('not-a-project')).toBeNull();
  });
});

describe('WILDTRAILS-T20 where and when on the chip', () => {
  const fresh = (): TargetWhereWhen => ({ where: null, when: null });
  const PHASES: DayPhase[] = ['dawn', 'day', 'dusk', 'night'];
  const find = (pick: (r: (typeof MISSIONS)[string]['requirement']) => boolean): string => {
    const id = MISSION_ORDER.find((m) => pick(MISSIONS[m].requirement));
    if (!id) throw new Error('no mission of that shape');
    return id;
  };
  /** A phase the species is out in. */
  const outPhase = (sp: SpeciesId): DayPhase => (SPECIES[sp].activityWindow === 'any' ? 'day' : SPECIES[sp].activityWindow);

  it('WILDTRAILS-T20 a target from another land names that land', () => {
    const id = find((r) => r.kind === 'catch-species' && SPECIES[r.species].biome !== 'meadow');
    const sp = (MISSIONS[id].requirement as { species: SpeciesId }).species;
    const home = SPECIES[sp].biome;
    const ww = targetWhereWhen(id, 'meadow', outPhase(sp), fresh())!;
    expect(ww.where).toBe(home);
    expect(whereWhenLine(ww)).toContain(BIOMES[home].displayName);
    // a catch-in-biome mission for another land names that land too
    const bid = find((r) => r.kind === 'catch-in-biome' && r.biome !== 'meadow');
    const biome = (MISSIONS[bid].requirement as { biome: BiomeId }).biome;
    expect(targetWhereWhen(bid, 'meadow', 'day', fresh())!.where).toBe(biome);
  });

  it('WILDTRAILS-T20 a target not out now says when it is out', () => {
    const id = find((r) => r.kind === 'catch-species' && SPECIES[r.species].activityWindow === 'night');
    const sp = (MISSIONS[id].requirement as { species: SpeciesId }).species;
    const home = SPECIES[sp].biome;
    const ww = targetWhereWhen(id, home, 'day', fresh())!;
    expect(ww).toEqual({ where: null, when: 'night' });
    expect(whereWhenLine(ww)).toBe(TARGET_CHIP.when.night);
    expect(targetWhereWhen(id, home, 'night', fresh())).toEqual({ where: null, when: null }); // out now → nothing
    // land and time join with the separator
    const elsewhere: BiomeId = home === 'meadow' ? 'woodland' : 'meadow';
    expect(whereWhenLine(targetWhereWhen(id, elsewhere, 'day', fresh()))).toBe(
      BIOMES[home].displayName + TARGET_CHIP.separator + TARGET_CHIP.when.night,
    );
  });

  it('WILDTRAILS-T20 a target here and out now adds no line', () => {
    let checked = 0;
    for (const id of MISSION_ORDER) {
      const r = MISSIONS[id].requirement;
      if (r.kind !== 'catch-species' && r.kind !== 'track-and-catch') continue;
      const ww = targetWhereWhen(id, SPECIES[r.species].biome, outPhase(r.species), fresh())!;
      expect(ww).toEqual({ where: null, when: null });
      expect(whereWhenLine(ww)).toBe('');
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    expect(whereWhenLine(null)).toBe('');
    expect(targetWhereWhen('not-a-mission', 'meadow', 'day', fresh())).toBeNull();
  });

  it('WILDTRAILS-T20 a time-of-day mission names its time and no land', () => {
    const id = find((r) => r.kind === 'catch-in-timephase' && r.phase === 'dusk');
    expect(targetWhereWhen(id, 'coast', 'day', fresh())).toEqual({ where: null, when: 'dusk' });
    expect(targetWhereWhen(id, 'coast', 'dusk', fresh())).toEqual({ where: null, when: null });
    // a land mission names its land and never a time
    const bid = find((r) => r.kind === 'catch-in-biome');
    const biome = (MISSIONS[bid].requirement as { biome: BiomeId }).biome;
    const other: BiomeId = biome === 'meadow' ? 'woodland' : 'meadow';
    for (const phase of PHASES) {
      expect(targetWhereWhen(bid, other, phase, fresh())).toEqual({ where: biome, when: null });
    }
  });

  it('WILDTRAILS-T20 a research time and the cave are read right', () => {
    const rid = find((r) => r.kind === 'research' && r.phase === 'night');
    const rsp = (MISSIONS[rid].requirement as { species: SpeciesId }).species;
    expect(targetWhereWhen(rid, SPECIES[rsp].biome, 'day', fresh())!.when).toBe('night'); // the condition's time
    expect(targetWhereWhen(rid, SPECIES[rsp].biome, 'night', fresh())!.when).toBeNull();
    // a cave animal is never said to be out later
    // (no shipped mission names a cave animal yet, so a temporary entry stands in; the rule reads MISSIONS live)
    const caveSpecies = SPECIES_ORDER.filter((s) => SPECIES[s].biome === 'cave');
    expect(caveSpecies.length).toBeGreaterThan(0);
    const probe = 'wt20-cave-probe';
    const base = MISSIONS[rid];
    try {
      for (const species of caveSpecies) {
        MISSIONS[probe] = { ...base, id: probe, requirement: { kind: 'catch-species', species, count: 1 } };
        expect(SPECIES[species].activityWindow).toBe('any');
        for (const phase of PHASES) {
          expect(targetWhereWhen(probe, 'cave', phase, fresh())).toEqual({ where: null, when: null });
        }
        expect(targetWhereWhen(probe, 'meadow', 'day', fresh())).toEqual({ where: 'cave', when: null });
      }
    } finally {
      delete MISSIONS[probe];
    }
  });

  it('WILDTRAILS-T20 the chip still names the same animal and count for every mission', () => {
    const journal = createJournal();
    const scratch = fresh();
    for (const id of MISSION_ORDER) {
      const before = targetForMission(id, journal)!;
      targetWhereWhen(id, 'meadow', 'day', scratch);
      const after = targetForMission(id, journal)!;
      expect(after).toEqual(before);
      expect(after.species).toBe(speciesForChallenge(MISSIONS[id].requirement as CatchChallenge));
      expect(after.count).toBe(MISSIONS[id].requirement.count);
    }
    expect(targetWhereWhen(MISSION_ORDER[0], 'meadow', 'day', scratch)).toBe(scratch); // reuses `out`
  });
});

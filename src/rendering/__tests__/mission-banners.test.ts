import { describe, expect, it } from 'vitest';
import { missionBannerMessages } from '../missionBanners';
import { evaluateCatch, type MissionEval } from '../../game/Missions';
import { createJournal, recordCatch } from '../../state/Journal';
import { MISSIONS, BIOMES } from '../../utils/constants';

const evalResult = (over: Partial<MissionEval>): MissionEval => ({
  progressed: [],
  completed: [],
  unlocked: [],
  pointsAwarded: 0,
  creditsAwarded: 0,
  hints: [],
  ...over,
});

describe('missionBannerMessages — completion + unlock fire player-facing notices', () => {
  it('a completed mission yields a mission banner naming it + the reward', () => {
    const msgs = missionBannerMessages(evalResult({ completed: ['meadow-survey'] }));
    expect(msgs).toHaveLength(1);
    expect(msgs[0].kind).toBe('mission');
    expect(msgs[0].text).toContain(MISSIONS['meadow-survey'].title); // "Meadow Survey"
    expect(msgs[0].text).toContain(`+${MISSIONS['meadow-survey'].rewardPoints} pts`);
  });

  it('a biome unlock yields a distinct unlock banner naming the area', () => {
    const msgs = missionBannerMessages(evalResult({ unlocked: ['woodland'] }));
    expect(msgs).toHaveLength(1);
    expect(msgs[0].kind).toBe('unlock');
    expect(msgs[0].text).toContain(BIOMES.woodland.displayName); // "Woodland"
  });

  it('completion + unlock in one event: both fire, unlock LAST (the payoff lingers)', () => {
    const msgs = missionBannerMessages(
      evalResult({ completed: ['meadow-dusk'], unlocked: ['woodland'] }),
    );
    expect(msgs.map((m) => m.kind)).toEqual(['mission', 'unlock']);
  });

  it('a catch that completes nothing produces NO banner (no per-catch spam)', () => {
    expect(missionBannerMessages(evalResult({ progressed: ['meadow-survey'] }))).toEqual([]);
  });
});

describe('Clues from catches', () => {
  it('WILDTRAILS-T44 a catch that misses three challenges shows one clue', () => {
    const journal = createJournal();
    recordCatch(journal, 'fieldmouse', 1);
    const result = evaluateCatch(journal, { species: 'fieldmouse', biome: 'meadow', phase: 'day', bait: null });
    const firstClue = MISSIONS['research-mouse-night'].hint;
    expect(result.hints).toHaveLength(3);
    expect(missionBannerMessages(result)).toEqual([{ text: firstClue, kind: 'hint' }]);
  });

  it('WILDTRAILS-T44 a catch that misses one challenge still shows its clue', () => {
    const journal = createJournal();
    recordCatch(journal, 'hedgehog', 1);
    const result = evaluateCatch(journal, { species: 'hedgehog', biome: 'meadow', phase: 'dusk', bait: null });
    const clue = MISSIONS['research-hedgehog-insects'].hint;
    expect(result.hints).toEqual([clue]);
    expect(missionBannerMessages(result)).toEqual([{ text: clue, kind: 'hint' }]);
  });
});

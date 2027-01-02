import { describe, expect, it } from 'vitest';
import {
  startResearch,
  canStartResearch,
  evaluateResearch,
  completeResearch,
  isResearchReady,
  researchState,
  unlockedResearchLayers,
  isLandStudyWaiting,
  landStudyWaiting,
} from '../Research';
import { addCredits } from '../Economy';
import { evaluateCatch } from '../Missions';
import { createJournal } from '../../state/Journal';
import { RESEARCH_PROJECTS, RESEARCH_ORDER } from '../../utils/constants';

/** A catch event of the given shape (the stream evaluateResearch reads). */
const ev = (species: string, biome: string, phase: string) =>
  ({ species, biome, phase }) as Parameters<typeof evaluateResearch>[1];
const dusk = (species: string) => ev(species, 'meadow', 'dusk');

describe('Research engine — the lifecycle (start -> advance by activity -> complete)', () => {
  it('starting spends the cost; a no-top-up project auto-completes when its activity is done', () => {
    const j = createJournal();
    addCredits(j, 20);
    expect(startResearch(j, 'study-hedgehog')).toBe(true); // cost 8
    expect(j.credits).toBe(12);
    expect(researchState(j, 'study-hedgehog').started).toBe(true);

    evaluateResearch(j, dusk('hedgehog'));
    evaluateResearch(j, dusk('hedgehog'));
    expect(researchState(j, 'study-hedgehog').completed).toBe(false); // 2/3
    const result = evaluateResearch(j, dusk('hedgehog')); // 3/3 -> auto-complete
    expect(researchState(j, 'study-hedgehog').completed).toBe(true);
    expect(result.completed).toContain('study-hedgehog');
    expect(result.rewards.some((r) => r.kind === 'journal-layer')).toBe(true);
  });

  it('a project only advances while STARTED (no progress before start)', () => {
    const j = createJournal();
    evaluateResearch(j, dusk('hedgehog')); // not started -> ignored
    expect(researchState(j, 'study-hedgehog').progress).toBe(0);
  });

  it("can't start when broke (a START gate, never a spend when unaffordable)", () => {
    const j = createJournal(); // 0 credits
    expect(canStartResearch(j, 'study-hedgehog')).toBe(false);
    expect(startResearch(j, 'study-hedgehog')).toBe(false);
    expect(researchState(j, 'study-hedgehog').started).toBe(false);
    expect(j.credits).toBe(0);
  });

  it('the top-up is charged at COMPLETION (a sink), not before', () => {
    const j = createJournal();
    addCredits(j, 100);
    startResearch(j, 'study-after-dark'); // cost 10
    expect(j.credits).toBe(90);
    for (let i = 0; i < 3; i++) evaluateResearch(j, ev('fieldmouse', 'meadow', 'night'));
    j.missions['research-mouse-night'] = { progress: 1, completed: true }; // knowledge met (by play)
    expect(j.credits).toBe(90); // top-up NOT charged by the activity / auto-complete
    expect(completeResearch(j, 'study-after-dark')).not.toBeNull();
    expect(j.credits).toBe(80); // top-up 10 charged at completion
    expect(researchState(j, 'study-after-dark').completed).toBe(true);
  });
});

describe('Research engine — anti-grind / anti-wall', () => {
  it('every project requirement is SMALL (<= 5) — a reward for playing, not a farm', () => {
    for (const id of RESEARCH_ORDER) {
      expect(RESEARCH_PROJECTS[id].activityRequirement.count).toBeLessThanOrEqual(5);
    }
  });

  it('a simple project is reliably completable by doing its activity (no wall)', () => {
    const j = createJournal();
    addCredits(j, RESEARCH_PROJECTS['study-hedgehog'].cost);
    startResearch(j, 'study-hedgehog');
    for (let i = 0; i < RESEARCH_PROJECTS['study-hedgehog'].activityRequirement.count; i++) {
      evaluateResearch(j, dusk('hedgehog'));
    }
    expect(isResearchReady(j, 'study-hedgehog')).toBe(false); // already completed (auto)
    expect(researchState(j, 'study-hedgehog').completed).toBe(true);
  });
});

describe('Research engine — unlockedResearchLayers (the R0b reward derivation)', () => {
  it('a completed journal-layer project exposes its layer (= a species id); none before completion', () => {
    const j = createJournal();
    expect(unlockedResearchLayers(j).size).toBe(0); // nothing completed
    addCredits(j, 20);
    startResearch(j, 'study-hedgehog'); // reward layer = 'hedgehog'
    evaluateResearch(j, dusk('hedgehog'));
    expect(unlockedResearchLayers(j).has('hedgehog')).toBe(false); // 1/3 — not yet
    evaluateResearch(j, dusk('hedgehog'));
    evaluateResearch(j, dusk('hedgehog')); // 3/3 -> auto-complete
    expect(unlockedResearchLayers(j).has('hedgehog')).toBe(true); // the layer is now derived
  });
});

describe('WILDTRAILS-T52 a land study waits until it is started', () => {
  const PINE = 'unlock-the-pineforest';

  it('WILDTRAILS-T52 a land study waits from the moment its land opens until it is started', () => {
    const j = createJournal();
    for (let i = 0; i < 5; i++) evaluateCatch(j, ev('fieldmouse', 'meadow', 'day'));
    for (let i = 0; i < 2; i++) evaluateCatch(j, ev('quail', 'meadow', 'dawn'));
    evaluateCatch(j, dusk('hedgehog'));
    expect(landStudyWaiting(j)).toBe(false);

    const result = evaluateCatch(j, dusk('hedgehog'));
    expect(result.unlocked).toContain('woodland');
    expect(isLandStudyWaiting(j, PINE)).toBe(true);
    expect(landStudyWaiting(j)).toBe(true);
    expect(startResearch(j, PINE)).toBe(true);
    expect(isLandStudyWaiting(j, PINE)).toBe(false);
    expect(landStudyWaiting(j)).toBe(false);
  });

  it('WILDTRAILS-T52 a land study the player cannot use is not waiting', () => {
    const locked = createJournal(); // the Woodland is still closed
    expect(isLandStudyWaiting(locked, PINE)).toBe(false);
    const opened = createJournal();
    opened.unlockedBiomes.push('woodland', 'pineforest'); // the land it opens is open already
    expect(isLandStudyWaiting(opened, PINE)).toBe(false);
    expect(landStudyWaiting(opened)).toBe(false);
    expect(isLandStudyWaiting(opened, 'no-such-study')).toBe(false);
  });

  it('WILDTRAILS-T52 a new journal has no study waiting', () => {
    const j = createJournal();
    expect(landStudyWaiting(j)).toBe(false);
    for (const id of RESEARCH_ORDER) expect(isLandStudyWaiting(j, id), id).toBe(false);
  });

  it('WILDTRAILS-T52 a catch before the start still does not count', () => {
    const j = createJournal();
    j.unlockedBiomes.push('woodland');
    evaluateResearch(j, ev('squirrel', 'woodland', 'day'));
    expect(researchState(j, PINE).progress).toBe(0);
    expect(isLandStudyWaiting(j, PINE)).toBe(true); // still waiting: the catch was not recorded
    startResearch(j, PINE);
    evaluateResearch(j, ev('squirrel', 'woodland', 'day'));
    expect(researchState(j, PINE).progress).toBe(1);
  });
});

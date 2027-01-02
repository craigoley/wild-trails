// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { TargetChip } from '../TargetChip';
import { MissionPanel } from '../MissionPanel';
import { createJournal, recordCatch } from '../../state/Journal';
import { MISSIONS, MISSION_ORDER, SPECIES, SPECIES_ORDER, TARGET_CHIP } from '../../utils/constants';
import { signatureSpecies, targetForMission, type CatchTarget } from '../../game/catchTarget';
import { newAnimalTarget } from '../../game/trackedTarget';
import { createWorld, unlockBiome, wayToLand } from '../../game/World';
import css from '../../style.css?raw';

/**
 * §HUD catch-target (ii) — the play-screen chip + tap-to-track (DOM). ⚠️ Contextual: hidden with no
 * target; the portrait + count when tracked; the .is-near pulse class toggles. Tap-to-track adds a quiet
 * button per active mission row → the boundary callback. The clean-not-cluttered FEEL is Craig's gate.
 */

const target = (over: Partial<CatchTarget>): CatchTarget => ({ species: 'hedgehog', progress: 0, count: 3, ...over });

describe('TargetChip — contextual presence + the count + the near pulse', () => {
  it('null target → hidden; a tracked target → shown with the portrait + name + count', () => {
    const chip = new TargetChip(document.body);
    const el = document.querySelector('.hud-target') as HTMLElement;

    chip.update(null, null, false);
    expect(el.style.display).toBe('none'); // contextual — nothing tracked, nothing shown

    chip.update(target({ progress: 1 }), null, false);
    expect(el.style.display).not.toBe('none');
    expect(el.querySelector('.species-thumb')).not.toBeNull(); // the slice-(i) portrait
    expect(el.querySelector('.hud-target-name')!.textContent).toBe(SPECIES.hedgehog.displayName);
    expect(el.querySelector('.hud-target-count')!.textContent).toBe('1/3');
    document.body.innerHTML = '';
  });

  it('⚠️ pulses (.is-near) only when the target is near (a gentle nudge, toggled per frame)', () => {
    const chip = new TargetChip(document.body);
    const el = document.querySelector('.hud-target') as HTMLElement;
    chip.update(target({}), null, true);
    expect(el.classList.contains('is-near')).toBe(true);
    chip.update(target({}), null, false);
    expect(el.classList.contains('is-near')).toBe(false); // off when not near
    document.body.innerHTML = '';
  });
});

describe('MissionPanel — tap-to-track (the chip’s override)', () => {
  it('active rows carry a Track button; clicking it fires onTrack + marks it tracking', () => {
    const panel = new MissionPanel(document.body);
    let tracked: string | null = null;
    panel.setOnTrack((id) => (tracked = id));
    panel.refresh(createJournal(), { offered: 0, started: 0, progressed: 0, completed: 0, rewardsClaimed: 0 }, false);

    const btn = document.querySelector('.mission-track') as HTMLButtonElement;
    expect(btn).not.toBeNull(); // a quiet track affordance on an active mission
    expect(btn.dataset.mid).toBeTruthy();
    btn.click();
    expect(tracked).toBe(btn.dataset.mid); // the boundary got the tracked id
    expect(btn.classList.contains('is-tracked')).toBe(true); // reflected in place (no full refresh)
    document.body.innerHTML = '';
  });

  it('WILDTRAILS-T45 the missions panel marks the mission on the chip', () => {
    const container = document.createElement('div');
    const panel = new MissionPanel(container);
    const journal = createJournal();
    const telemetry = { offered: 0, started: 0, progressed: 0, completed: 0, rewardsClaimed: 0 };

    panel.setTracked('meadow-dawn');
    panel.refresh(journal, telemetry, false);
    expect(container.querySelector('.mission-track.is-tracked')?.getAttribute('data-mid')).toBe('meadow-dawn');

    panel.setTracked('meadow-dusk');
    panel.refresh(journal, telemetry, false);
    const tracked = container.querySelectorAll<HTMLButtonElement>('.mission-track.is-tracked');
    expect(Array.from(tracked, (button) => [button.dataset.mid, button.textContent])).toEqual([
      ['meadow-dusk', '◉ Tracking'],
    ]);
    expect(container.querySelector('.mission-track[data-mid="meadow-dawn"]')?.textContent).toBe('◎ Track');
  });
});

describe('WILDTRAILS-T40 the chip names what the mission counts', () => {
  /** The chip's name and label for a mission, as main.ts's frame feeds it (a reused scratch target). */
  const chipFor = (id: string): { name: string; label: string } => {
    document.body.innerHTML = '';
    const chip = new TargetChip(document.body);
    const el = document.querySelector('.hud-target') as HTMLElement;
    const scratch: CatchTarget = { species: 'hedgehog', progress: 0, count: 0 };
    chip.update(targetForMission(id, createJournal(), scratch), null, false);
    return { name: el.querySelector('.hud-target-name')!.textContent!, label: el.getAttribute('aria-label')! };
  };

  it("WILDTRAILS-T40 a land mission's chip says Any animal", () => {
    const id = MISSION_ORDER.find((m) => MISSIONS[m].requirement.kind === 'catch-in-biome')!;
    const stand = targetForMission(id, createJournal())!.species;
    const { name, label } = chipFor(id);
    expect(name).toBe('Any animal');
    expect(name).toBe(TARGET_CHIP.anyAnimal);
    expect(name).not.toBe(SPECIES[stand].displayName);
    expect(label.startsWith('Any animal, ')).toBe(true);
    document.body.innerHTML = '';
  });

  it("WILDTRAILS-T40 a time-of-day mission's chip says Any animal", () => {
    const id = MISSION_ORDER.find((m) => MISSIONS[m].requirement.kind === 'catch-in-timephase')!;
    const stand = targetForMission(id, createJournal())!.species;
    const { name, label } = chipFor(id);
    expect(name).toBe('Any animal');
    expect(name).not.toBe(SPECIES[stand].displayName);
    expect(label).toContain('Any animal');
    expect(label).not.toContain(SPECIES[stand].displayName);
    document.body.innerHTML = '';
  });

  it("WILDTRAILS-T40 a species mission's chip still names its species", () => {
    let checked = 0;
    for (const id of MISSION_ORDER) {
      const r = MISSIONS[id].requirement;
      if (r.kind !== 'catch-species' && r.kind !== 'track-and-catch' && r.kind !== 'research') continue;
      const { name, label } = chipFor(id);
      expect(name, id).toBe(SPECIES[r.species].displayName);
      expect(label.startsWith(SPECIES[r.species].displayName + ', '), id).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    document.body.innerHTML = '';
  });

  it('WILDTRAILS-T40 the name is rebuilt when the same stand-in goes from a species to any animal', () => {
    document.body.innerHTML = '';
    const chip = new TargetChip(document.body);
    const el = document.querySelector('.hud-target') as HTMLElement;
    chip.update(target({ progress: 1 }), null, false);
    expect(el.querySelector('.hud-target-name')!.textContent).toBe(SPECIES.hedgehog.displayName);
    chip.update(target({ progress: 1, anyAnimal: true }), null, false);
    expect(el.querySelector('.hud-target-name')!.textContent).toBe('Any animal');
    document.body.innerHTML = '';
  });
});

describe('WILDTRAILS-T42 the chip draws no one animal for an any-animal mission', () => {
  const chipEl = (t: CatchTarget): HTMLElement => {
    document.body.innerHTML = '';
    const chip = new TargetChip(document.body);
    chip.update(t, null, false);
    return document.querySelector('.hud-target') as HTMLElement;
  };

  it("WILDTRAILS-T42 an any-animal chip shows no one animal's picture", () => {
    for (const id of MISSION_ORDER) {
      const k = MISSIONS[id].requirement.kind;
      if (k !== 'catch-in-biome' && k !== 'catch-in-timephase') continue;
      const t = targetForMission(id, createJournal())!;
      const el = chipEl(t);
      expect(el.querySelector('.species-thumb'), id).toBeNull();
      expect(el.innerHTML, id).not.toContain(SPECIES[t.species].displayName);
      expect(el.getAttribute('aria-label')!, id).not.toContain(SPECIES[t.species].displayName);
      expect(el.querySelector('.hud-target-name')!.textContent, id).toBe('Any animal');
      expect(el.querySelector('.hud-target-count')!.textContent, id).toBe(`0/${t.count}`);
    }
    document.body.innerHTML = '';
  });

  it("WILDTRAILS-T42 a species mission's chip still shows its portrait", () => {
    let checked = 0;
    for (const id of MISSION_ORDER) {
      const r = MISSIONS[id].requirement;
      if (r.kind !== 'catch-species' && r.kind !== 'track-and-catch' && r.kind !== 'research') continue;
      const el = chipEl(targetForMission(id, createJournal())!);
      const thumb = el.querySelector('.species-thumb');
      expect(thumb, id).not.toBeNull();
      expect(thumb!.getAttribute('aria-label'), id).toBe(SPECIES[r.species].displayName);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    document.body.innerHTML = '';
  });

  it('WILDTRAILS-T42 the portrait comes back when the same stand-in goes from any animal to a species', () => {
    document.body.innerHTML = '';
    const chip = new TargetChip(document.body);
    const el = document.querySelector('.hud-target') as HTMLElement;
    chip.update(target({ anyAnimal: true }), null, false);
    expect(el.querySelector('.species-thumb')).toBeNull();
    chip.update(target({}), null, false);
    expect(el.querySelector('.species-thumb')).not.toBeNull();
    document.body.innerHTML = '';
  });
});

describe('WILDTRAILS-T51 the chip points to animals missing from the journal', () => {
  it('WILDTRAILS-T51 the new animal chip keeps the name a surprise', () => {
    document.body.innerHTML = '';
    const chip = new TargetChip(document.body);
    const el = document.querySelector('.hud-target') as HTMLElement;
    const missing = target({ species: 'mountainhare', progress: 1, count: 3, newAnimal: true });
    chip.update(missing, null, false, { where: null, when: 'dusk' });

    expect(el.style.display).not.toBe('none');
    expect(el.querySelector('.hud-target-name')!.textContent).toBe(TARGET_CHIP.newAnimal);
    expect(el.querySelector('.hud-target-count')!.textContent).toBe('1/3 recorded');
    expect(el.querySelector('.hud-target-where')!.textContent).toBe('out at dusk');
    expect(el.querySelector('.species-thumb')).toBeNull(); // no picture of one animal
    expect(el.classList.contains('is-any')).toBe(true);
    expect(el.getAttribute('aria-label')).toBe('New animal, 1 of 3 recorded, out at dusk. Open the field journal');
    for (const id of Object.keys(SPECIES) as (keyof typeof SPECIES)[]) {
      const name = SPECIES[id].displayName;
      expect(el.innerHTML, id).not.toContain(name);
      expect(el.getAttribute('aria-label')!, id).not.toContain(name);
    }

    // Out now and in this land: no third line, and the label says so.
    chip.update(missing, null, false, { where: null, when: null });
    expect(el.querySelector('.hud-target-where')).toBeNull();
    expect(el.getAttribute('aria-label')).toBe('New animal, 1 of 3 recorded, Open the field journal');

    // Going back to a mission restores its words (the stand-in alone did not change).
    chip.update(target({ progress: 1 }), null, false);
    expect(el.querySelector('.hud-target-name')!.textContent).toBe(SPECIES.hedgehog.displayName);
    expect(el.querySelector('.hud-target-count')!.textContent).toBe('1/3');
    expect(el.getAttribute('aria-label')).toContain('Show target details');
    expect(el.querySelector('.species-thumb')).not.toBeNull();
    document.body.innerHTML = '';
  });
});

describe('WILDTRAILS-T53 the chip has an arrow to the land it names', () => {
  const woodland = { where: 'woodland', when: 'night' } as const;
  const fresh = (): { chip: TargetChip; el: HTMLElement } => {
    document.body.innerHTML = '';
    const chip = new TargetChip(document.body);
    return { chip, el: document.querySelector('.hud-target') as HTMLElement };
  };

  it('WILDTRAILS-T53 the chip shows and says which way to go', () => {
    const { chip, el } = fresh();
    chip.update(target({ anyAnimal: true }), null, false, woodland, 5);
    const arrows = el.querySelectorAll('.hud-target-way');
    expect(arrows.length).toBe(1);
    expect(arrows[0].querySelectorAll('svg').length).toBe(1);
    expect((arrows[0] as HTMLElement).style.transform).toBe('rotate(225deg)');
    expect(TARGET_CHIP.ways[5]).toBe('down and left');
    expect(el.getAttribute('aria-label')).toContain('Go down and left. ');
    // On the count's own line.
    expect(el.querySelector('.hud-target-count')!.parentElement).toBe(arrows[0].parentElement);
  });

  it('WILDTRAILS-T53 the arrow turns as the player walks', () => {
    const { chip, el } = fresh();
    chip.update(target({ anyAnimal: true }), null, false, woodland, 5);
    chip.update(target({ anyAnimal: true }), null, false, woodland, 6);
    expect(el.querySelectorAll('.hud-target-way').length).toBe(1);
    expect((el.querySelector('.hud-target-way') as HTMLElement).style.transform).toBe('rotate(270deg)');
    expect(el.getAttribute('aria-label')).toContain('Go left. ');
  });

  it('WILDTRAILS-T53 a target in this land has no arrow', () => {
    const { chip, el } = fresh();
    chip.update(target({ anyAnimal: true }), null, false, { where: null, when: 'night' }, null);
    expect(el.querySelector('.hud-target-way')).toBeNull();
    expect(el.getAttribute('aria-label')).not.toContain('Go ');
    chip.update(target({ anyAnimal: true }), null, false, woodland, 2);
    chip.update(target({ anyAnimal: true }), null, false, woodland, null); // the way is gone: so is the arrow
    expect(el.querySelector('.hud-target-way')).toBeNull();
    expect(el.getAttribute('aria-label')).not.toContain('Go ');
  });

  it('WILDTRAILS-T53 the chip keeps its words beside the arrow', () => {
    const { chip, el } = fresh();
    const any = target({ anyAnimal: true, progress: 0, count: 4 });
    chip.update(any, null, false, woodland, null);
    const words = (): (string | null)[] =>
      ['.hud-target-name', '.hud-target-count', '.hud-target-where'].map((q) => el.querySelector(q)!.textContent);
    const without = words();
    chip.update(any, null, false, woodland, 3);
    expect(words()).toEqual(without);
    expect(without).toEqual([TARGET_CHIP.anyAnimal, '0/4', 'Woodland · out at night']);
    expect(el.getAttribute('aria-label')).toBe('Any animal, 0 of 4, Woodland · out at night. Go down and right. Show target details');
    document.body.innerHTML = '';
  });

  it('keeps the arrow out of the count layout when the Highlands journal count sets the width', () => {
    const journal = createJournal();
    for (const id of MISSION_ORDER) {
      const mission = MISSIONS[id];
      if (!mission.standalone) journal.missions[id] = { progress: mission.requirement.count, completed: true };
    }
    for (const id of SPECIES_ORDER) if (id !== 'dotterel') recordCatch(journal, id, 0);
    const world = createWorld();
    for (const land of world.order) {
      if (unlockBiome(world, land)) journal.unlockedBiomes.push(land);
    }
    const gap = newAnimalTarget(null, journal, 'meadow', 'day', { land: 'meadow', found: 0, total: 0, where: null, when: null })!;
    expect(gap).toMatchObject({ where: 'highlands', when: null, found: 2, total: 3 });
    const way = wayToLand(world, 'meadow', 0, 0, gap.land);
    expect(way).not.toBeNull();

    const { chip, el } = fresh();
    const style = document.createElement('style');
    style.textContent = css;
    document.body.append(style);
    chip.update(target({ species: signatureSpecies(gap.land), newAnimal: true, progress: gap.found, count: gap.total }), null, false, gap, way);

    expect(el.querySelector('.hud-target-name')!.textContent).toBe('New animal');
    expect(el.querySelector('.hud-target-count')!.textContent).toBe('2/3 recorded');
    expect(el.querySelector('.hud-target-where')!.textContent).toBe('Highlands');
    // jsdom has no layout engine, but an out-of-flow arrow cannot add to the count row's intrinsic width.
    const arrow = el.querySelector('.hud-target-way')!;
    expect(getComputedStyle(arrow).position).toBe('absolute');
    expect(getComputedStyle(arrow.parentElement!).position).toBe('relative');
    document.body.innerHTML = '';
  });
});

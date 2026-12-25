// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { JournalPanel } from '../JournalPanel';
import { MissionPanel } from '../MissionPanel';
import { Controls } from '../../input/Controls';
import { createJournal, recordCatch } from '../../state/Journal';
import { MISSIONS, MISSION_ORDER } from '../../utils/constants';
import { unlockLines } from '../unlockLines';

const telemetry = { offered: 0, started: 0, progressed: 0, completed: 0, rewardsClaimed: 0 };

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Journal panel — grouped by biome', () => {
  it('renders all 5 biome headers, inside the scroll body, with the overall total kept', () => {
    const p = new JournalPanel(document.body);
    p.refresh(createJournal());
    expect(document.querySelectorAll('.journal-biome')).toHaveLength(16); // all 16 biomes (+ §savanna African Savanna) (+ §desert Sonoran Desert) shown (+ §migration Estuary) (+ §hedgerow Hedgerow + Hazel Copse) (+ Alpine Summit, §4.2)
    // The grouping lives INSIDE the scroll body — the scroll architecture is untouched.
    expect(document.querySelector('.journal-scroll > .journal-grid > .journal-biome')).not.toBeNull();
    // Overall "X of N" total still in the panel header.
    expect(document.querySelector('.journal-title')!.textContent).toContain('0 of 76');
  });

  it('undiscovered species stay "???" (name NOT leaked) under their biome header', () => {
    const p = new JournalPanel(document.body);
    p.refresh(createJournal()); // nothing found
    const grid = document.querySelector('.journal-grid')!;
    // Biome NAME shows (the header); species names do NOT.
    expect(grid.textContent).toContain('Highlands');
    expect(grid.textContent).not.toContain('Rock Ptarmigan');
    expect(grid.textContent).not.toContain('Dotterel');
    expect(document.querySelectorAll('.journal-silhouette').length).toBeGreaterThan(0);
  });

  it('a found species shows its card; locked biomes are marked, the Meadow is not', () => {
    const j = createJournal();
    recordCatch(j, 'fieldmouse', 1); // a meadow species
    const p = new JournalPanel(document.body);
    p.refresh(j);
    expect(document.querySelector('.journal-grid')!.textContent).toContain('Field Mouse');
    // Fresh-ish journal: Wetland + Highlands are locked (not earned) -> marked.
    expect(document.querySelectorAll('.journal-biome.locked').length).toBeGreaterThan(0);
    // The Meadow header is NOT locked.
    const meadow = [...document.querySelectorAll('.journal-biome')].find((h) =>
      h.textContent!.startsWith('Meadow'),
    )!;
    expect(meadow.classList.contains('locked')).toBe(false);
  });
});

describe('Mission panel — Active / Completed sections', () => {
  it('shows an Active section; the empty Completed section has no header (early game)', () => {
    const p = new MissionPanel(document.body);
    p.refresh(createJournal(), telemetry, false); // nothing completed yet
    const sections = [...document.querySelectorAll('.mission-section')].map((e) => e.textContent);
    expect(sections).toContain('Active');
    expect(sections).not.toContain('Completed'); // empty -> hidden
    // Sections live inside the scroll body (scroll architecture untouched).
    expect(document.querySelector('.mission-scroll > .mission-list > .mission-section')).not.toBeNull();
  });

  it('a completed mission moves to a Completed section', () => {
    const j = createJournal();
    j.missions['meadow-survey'] = { progress: 5, completed: true };
    const p = new MissionPanel(document.body);
    p.refresh(j, telemetry, false);
    const sections = [...document.querySelectorAll('.mission-section')].map((e) => e.textContent);
    expect(sections).toContain('Active');
    expect(sections).toContain('Completed');
  });
});

describe('WILDTRAILS-T21 Mission panel — what to do now, later lands in one fold', () => {
  const titleOf = (id: string): string => MISSIONS[id].title;
  const rowTitles = (root: ParentNode): string[] =>
    [...root.querySelectorAll('.mission-row .mission-title')].map((e) => e.textContent ?? '');

  it('WILDTRAILS-T21 a fresh journal opens on the Meadow missions', () => {
    const p = new MissionPanel(document.body);
    p.refresh(createJournal(), telemetry, false);
    const list = document.querySelector('.mission-list')!;
    const kids = [...list.children];
    const more = list.querySelector('details.mission-more') as HTMLDetailsElement;
    expect(more).not.toBeNull();
    expect(more.open).toBe(false);
    expect(list.querySelectorAll('details.mission-more')).toHaveLength(1);
    // Order: header, next-step lines, Active + Meadow rows, the fold.
    const first = kids[0] as HTMLElement;
    expect(first.textContent).toBe('Reach new lands');
    const firstRow = list.querySelector('.mission-row')!;
    const firstLine = list.querySelector('.unlock-line')!;
    expect(firstLine.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Direct children of the list that are lines are the open next steps only.
    const open = [...list.querySelectorAll(':scope > .unlock-line')].map((e) => e.textContent ?? '');
    expect(open).toHaveLength(2);
    expect(open.some((t) => t.includes('Woodland'))).toBe(true);
    expect(open.some((t) => t.includes('Hedgerow'))).toBe(true);
    // Open missions are the Meadow's; a closed land's mission is inside the fold only.
    const openRows = rowTitles(list).filter((_, i) => !more.contains(list.querySelectorAll('.mission-row')[i]));
    expect(openRows.length).toBeGreaterThan(0);
    expect(openRows).toContain(titleOf('meadow-survey'));
    expect(openRows).not.toContain(titleOf('woodland-survey'));
    expect(rowTitles(more)).toContain(titleOf('woodland-survey'));
    expect(more.querySelector('summary')!.textContent).toMatch(/^Later lands · \d+$/);
    expect(kids[kids.length - 1]).toBe(more);
  });

  it('WILDTRAILS-T21 Space and Enter on the later-lands fold are left to the browser, not the catch key', () => {
    new MissionPanel(document.body).refresh(createJournal(), telemetry, false);
    const intent = new Controls(document.body).intent;
    const summary = document.querySelector('.mission-more > summary') as HTMLElement;
    for (const key of [' ', 'Enter']) {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      summary.dispatchEvent(ev);
      window.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
      expect(ev.defaultPrevented).toBe(false);
      expect(intent.catchPressed).toBe(false);
    }
  });

  it('WILDTRAILS-T21 the later-lands fold keeps its state and follows unlocks', () => {
    const p = new MissionPanel(document.body);
    const j = createJournal();
    p.refresh(j, telemetry, false);
    let more = document.querySelector('details.mission-more') as HTMLDetailsElement;
    more.open = true;
    more.dispatchEvent(new Event('toggle'));
    // A catch rebuilds the list; the fold stays open.
    j.missions['meadow-survey'] = { progress: 1, completed: false };
    p.refresh(j, telemetry, false);
    more = document.querySelector('details.mission-more') as HTMLDetailsElement;
    expect(more.open).toBe(true);
    // A land opened by research moves its missions out of the fold at once.
    expect(rowTitles(more)).toContain(titleOf('woodland-survey'));
    j.unlockedBiomes = ['woodland'];
    p.refresh(j, telemetry, false);
    more = document.querySelector('details.mission-more') as HTMLDetailsElement;
    expect(more.open).toBe(true);
    expect(rowTitles(more)).not.toContain(titleOf('woodland-survey'));
    const list = document.querySelector('.mission-list')!;
    expect(rowTitles(list)).toContain(titleOf('woodland-survey'));
    // Closing it is remembered too.
    more.open = false;
    more.dispatchEvent(new Event('toggle'));
    j.missions['meadow-survey'] = { progress: 2, completed: false };
    p.refresh(j, telemetry, false);
    expect((document.querySelector('details.mission-more') as HTMLDetailsElement).open).toBe(false);
  });

  it('WILDTRAILS-T21 every mission is still listed once', () => {
    const j = createJournal();
    j.missions['meadow-survey'] = { progress: 5, completed: true };
    for (const unlocked of [[], ['woodland']]) {
      j.unlockedBiomes = unlocked;
      document.body.innerHTML = '';
      const p = new MissionPanel(document.body);
      p.refresh(j, telemetry, false);
      const titles = rowTitles(document.body);
      expect(titles).toHaveLength(MISSION_ORDER.length);
      for (const id of MISSION_ORDER) {
        expect(titles.filter((t) => t.replace(/^✓ /, '') === titleOf(id))).toHaveLength(1);
      }
    }
  });

  it('WILDTRAILS-T21 every unlock line is still drawn', () => {
    const j = createJournal();
    for (const unlocked of [[], ['woodland'], ['woodland', 'wetland', 'highlands']]) {
      j.unlockedBiomes = unlocked;
      document.body.innerHTML = '';
      const p = new MissionPanel(document.body);
      p.refresh(j, telemetry, false);
      const expected = unlockLines(j).filter((l) => l.unlocks !== null).length;
      expect(document.querySelectorAll('.unlock-line')).toHaveLength(expected);
    }
  });
});

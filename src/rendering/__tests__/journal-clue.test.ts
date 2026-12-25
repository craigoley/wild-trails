// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { JournalPanel } from '../JournalPanel';
import { missingClue } from '../journalGroups';
import { createJournal, recordCatch } from '../../state/Journal';
import {
  ACTIVITY_LABEL,
  BAIT_DISPLAY,
  PANEL_LABELS,
  SPECIES,
  SPECIES_INFO,
  SPECIES_ORDER,
} from '../../utils/constants';

/**
 * WILDTRAILS-T19 — a missing animal in an open land gives ONE true clue (its hour or its diet),
 * and its name stays a surprise. In a locked land the slot is exactly as before.
 */

beforeEach(() => {
  document.body.innerHTML = '';
});

const slots = () => [...document.querySelectorAll<HTMLElement>('.journal-silhouette')];
const idsIn = (biome: string) => SPECIES_ORDER.filter((id) => SPECIES[id].biome === biome);

describe('WILDTRAILS-T19', () => {
  it("WILDTRAILS-T19 a missing animal's clue is its hour or its diet", () => {
    let hour = 0;
    let diet = 0;
    for (const id of SPECIES_ORDER) {
      const def = SPECIES[id];
      const clue = missingClue(id);
      if (def.activityWindow !== 'any') {
        expect(clue).toBe(ACTIVITY_LABEL[def.activityWindow]);
        hour++;
      } else {
        expect(clue).toBe(`Diet: ${BAIT_DISPLAY[def.bait].label}`);
        diet++;
      }
      // one true fact, and never the name
      expect(clue).not.toContain(def.displayName);
    }
    expect(hour).toBeGreaterThan(0);
    expect(diet).toBeGreaterThan(0);
    // the whole Cave is round-the-clock, so it gets its diet, never "Active all day"
    for (const id of idsIn('cave')) expect(missingClue(id)).toMatch(/^Diet: /);
  });

  it('WILDTRAILS-T19 a missing animal in an open land shows its clue', () => {
    const j = createJournal(); // the meadow is always open
    new JournalPanel(document.body).refresh(j);
    const meadow = idsIn('meadow');
    expect(meadow.length).toBeGreaterThan(0);
    const clues = slots()
      .map((s) => s.querySelector('.card-facts')?.textContent)
      .filter((t): t is string => !!t);
    expect(clues.length).toBe(meadow.length); // exactly one clue line per open-land slot
    for (const id of meadow) expect(clues).toContain(missingClue(id));
  });

  it("WILDTRAILS-T19 a missing animal's slot keeps its name hidden", () => {
    const j = createJournal();
    j.unlockedBiomes = ['woodland', 'cave'];
    new JournalPanel(document.body).refresh(j);
    expect(slots().length).toBe(SPECIES_ORDER.length);
    expect(slots().filter((s) => s.querySelector('.card-facts')).length).toBeGreaterThan(0);
    for (const s of slots()) {
      const text = s.textContent!;
      expect(s.querySelector('.card-name')!.textContent).toBe('???');
      for (const id of SPECIES_ORDER) {
        expect(text).not.toContain(SPECIES[id].displayName);
        expect(text).not.toContain(SPECIES_INFO[id].fieldNote);
        expect(text).not.toContain(SPECIES[id].profile);
        expect(text).not.toContain(SPECIES_INFO[id].status);
      }
    }
  });

  it('WILDTRAILS-T19 a missing animal in a locked land shows no clue', () => {
    const j = createJournal(); // only the meadow is open
    recordCatch(j, 'rabbit', 1);
    new JournalPanel(document.body).refresh(j);
    const lockedIds = SPECIES_ORDER.filter((id) => SPECIES[id].biome !== 'meadow');
    const plain = slots().filter((s) => !s.querySelector('.card-facts'));
    expect(plain.length).toBe(lockedIds.length);
    for (const s of plain) {
      expect(s.querySelector('.silhouette-shape')).not.toBeNull();
      expect(s.querySelector('.card-name')!.textContent).toBe('???');
      expect(s.querySelector('.card-meta')!.textContent).toBe(PANEL_LABELS.notYetRecorded);
      expect(s.textContent).toBe(`???${PANEL_LABELS.notYetRecorded}`);
    }
  });
});

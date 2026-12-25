// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { JournalPanel } from '../JournalPanel';
import { createJournal } from '../../state/Journal';
import { BIOMES, SPECIES, SPECIES_ORDER, type BiomeId } from '../../utils/constants';

/**
 * WILDTRAILS-T23 — the journal opens on the land the player is in; every other land is one header line
 * that opens with a tap. The cards of a folded land stay in the grid, hidden, so the census is whole.
 */

beforeEach(() => {
  document.body.innerHTML = '';
});

const heads = () => [...document.querySelectorAll<HTMLButtonElement>('.journal-grid > .journal-biome')];
const cards = () => [...document.querySelectorAll<HTMLElement>('.journal-grid > .journal-card')];
const idsIn = (biome: string) => SPECIES_ORDER.filter((id) => SPECIES[id].biome === biome);
const headFor = (biome: BiomeId) => heads().find((h) => h.textContent!.startsWith(`${BIOMES[biome].displayName} — `))!;
/** The cards between a header and the next one. */
const cardsOf = (head: HTMLElement): HTMLElement[] => {
  const out: HTMLElement[] = [];
  for (let el = head.nextElementSibling; el && !el.classList.contains('journal-biome'); el = el.nextElementSibling) {
    out.push(el as HTMLElement);
  }
  return out;
};

describe('WILDTRAILS-T23', () => {
  it("WILDTRAILS-T23 the journal opens on the player's own land", () => {
    const j = createJournal();
    j.unlockedBiomes = ['woodland', 'cave'];
    const panel = new JournalPanel(document.body);
    panel.refresh(j);
    // before any showLand the Meadow is the open land
    expect(headFor('meadow').getAttribute('aria-expanded')).toBe('true');
    panel.showLand('woodland');
    for (const h of heads()) {
      const own = h === headFor('woodland');
      expect(h.getAttribute('aria-expanded')).toBe(String(own));
      const mine = cardsOf(h);
      expect(mine.length).toBeGreaterThan(0);
      for (const c of mine) expect(c.hidden).toBe(!own);
    }
    expect(cardsOf(headFor('woodland')).length).toBe(idsIn('woodland').length);
    // a rebuild keeps the open land
    j.unlockedBiomes = ['woodland', 'cave', 'wetland'];
    panel.refresh(j);
    expect(headFor('woodland').getAttribute('aria-expanded')).toBe('true');
    expect(headFor('meadow').getAttribute('aria-expanded')).toBe('false');
    expect(cardsOf(headFor('meadow')).every((c) => c.hidden)).toBe(true);
  });

  it('WILDTRAILS-T23 a land header opens and folds its land', () => {
    const j = createJournal();
    const panel = new JournalPanel(document.body);
    panel.refresh(j);
    panel.showLand('meadow');
    const cave = headFor('cave');
    expect(cave.tagName).toBe('BUTTON');
    expect(cave.getAttribute('aria-expanded')).toBe('false');
    cave.click(); // a key or a screen reader sends a click with a detail of 0
    expect(cave.getAttribute('aria-expanded')).toBe('true');
    expect(cardsOf(cave).every((c) => !c.hidden)).toBe(true);
    // the Meadow stays open beside it
    expect(headFor('meadow').getAttribute('aria-expanded')).toBe('true');
    cave.click();
    expect(cave.getAttribute('aria-expanded')).toBe('false');
    expect(cardsOf(cave).every((c) => c.hidden)).toBe(true);
    // a land the player opened survives a rebuild
    cave.click();
    j.unlockedBiomes = ['cave'];
    panel.refresh(j);
    expect(headFor('cave').getAttribute('aria-expanded')).toBe('true');
  });

  it('WILDTRAILS-T23 every land still has its header and tally', () => {
    const j = createJournal();
    const panel = new JournalPanel(document.body);
    panel.refresh(j);
    for (const biome of ['meadow', 'cave'] as BiomeId[]) {
      panel.showLand(biome);
      expect(heads()).toHaveLength(16);
      for (const h of heads()) expect(h.textContent).toMatch(/ — (\d+ of \d+|known)/);
      // folded or open, the panel holds every species' slot
      expect(cards()).toHaveLength(SPECIES_ORDER.length);
    }
  });
});

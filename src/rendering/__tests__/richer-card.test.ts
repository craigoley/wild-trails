// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { JournalPanel } from '../JournalPanel';
import { Controls } from '../../input/Controls';
import { createJournal, recordCatch, JOURNAL_SCHEMA_VERSION } from '../../state/Journal';
import { PANEL_LABELS, SPECIES, SPECIES_INFO } from '../../utils/constants';

const head = (s: string) => s.slice(0, 30); // a stable prefix to match against textContent

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Richer species card (§4.1a) — field-guide page for a DISCOVERED species', () => {
  it('shows the field-note synthesis + behaviour + status + the kept at-a-glance row', () => {
    const j = createJournal();
    recordCatch(j, 'hedgehog', 1);
    const p = new JournalPanel(document.body);
    p.refresh(j);
    const grid = document.querySelector('.journal-grid')!;
    expect(document.querySelector('.card-fieldnote')).not.toBeNull(); // the hero element
    expect(grid.textContent).toContain(head(SPECIES_INFO.hedgehog.fieldNote));
    expect(grid.textContent).toContain(head(SPECIES_INFO.hedgehog.behaviour));
    expect(grid.textContent).toContain(head(SPECIES_INFO.hedgehog.status));
    expect(grid.textContent).toContain('Diet:'); // the quiet at-a-glance facts kept
  });

  it('an UNDISCOVERED species stays ??? — no name or field note leaked (the reveal gate)', () => {
    const j = createJournal(); // nothing found
    const p = new JournalPanel(document.body);
    p.refresh(j);
    const grid = document.querySelector('.journal-grid')!;
    expect(grid.textContent).not.toContain('Hedgehog');
    expect(grid.textContent).not.toContain(head(SPECIES_INFO.hedgehog.fieldNote));
    expect(document.querySelectorAll('.journal-silhouette').length).toBeGreaterThan(0);
  });

  it('the richer cards live INSIDE the scroll body (scroll architecture intact)', () => {
    const j = createJournal();
    recordCatch(j, 'frog', 1);
    const p = new JournalPanel(document.body);
    p.refresh(j);
    expect(document.querySelector('.journal-scroll .journal-grid .card-fieldnote')).not.toBeNull();
  });

  it('discovery alone reveals the card (all-on-catch; current schema v7)', () => {
    expect(JOURNAL_SCHEMA_VERSION).toBe(7);
  });
});

const toggled = (d: Element) => new Promise<void>((r) => d.addEventListener('toggle', () => r(), { once: true }));
const recordedCards = () => [...document.querySelectorAll('.journal-card:not(.journal-silhouette)')];
const cardOf = (name: string) => recordedCards().find((c) => c.querySelector('.card-name')!.textContent === name)!;

describe('WILDTRAILS-T43', () => {
  it("WILDTRAILS-T43 a round-the-clock animal's card says day and night", () => {
    const j = createJournal();
    recordCatch(j, 'fieldmouse', 1);
    new JournalPanel(document.body).refresh(j);
    const card = cardOf(SPECIES.fieldmouse.displayName);
    expect(card.querySelector('.card-facts')!.textContent).toContain('Active day and night');
  });

  it("WILDTRAILS-T43 a cave animal's card still says round the clock in the dark", () => {
    const j = createJournal();
    j.unlockedBiomes.push('cave');
    recordCatch(j, 'eel', 1);
    const p = new JournalPanel(document.body);
    p.refresh(j);
    p.showLand('cave');
    const card = cardOf(SPECIES.eel.displayName);
    expect(card.querySelector('.card-facts')!.textContent).toContain('Active in the dark, round the clock');
  });

  it('WILDTRAILS-T43 an animal with a set hour still reads its hour', () => {
    const j = createJournal();
    recordCatch(j, 'hedgehog', 1);
    new JournalPanel(document.body).refresh(j);
    const card = cardOf(SPECIES.hedgehog.displayName);
    expect(card.querySelector('.card-facts')!.textContent).toContain('Active at dusk');
  });
});

describe('WILDTRAILS-T22 journal card reads at a glance', () => {
  it('WILDTRAILS-T22 a journal card shows its name and facts with the notes folded', () => {
    const j = createJournal();
    recordCatch(j, 'hedgehog', 1);
    new JournalPanel(document.body).refresh(j);
    const card = cardOf(SPECIES.hedgehog.displayName);
    const more = card.querySelector('details.card-more') as HTMLDetailsElement;
    expect(more).not.toBeNull();
    expect(more.open).toBe(false);
    expect(card.querySelectorAll('details').length).toBe(1);
    for (const sel of ['.card-name', '.card-facts', '.card-meta']) {
      const el = card.querySelector(sel)!;
      expect(el).not.toBeNull();
      expect(more.contains(el)).toBe(false);
    }
    expect(card.querySelector('.card-facts')!.textContent).toContain('Diet:');
    expect(card.querySelector('.card-facts')!.textContent).toContain('Habitat:');
    expect(card.querySelector('.card-meta')!.textContent).toContain('Caught ×1');
    expect(more.contains(card.querySelector('.card-fieldnote'))).toBe(true);
  });

  it('WILDTRAILS-T22 the field notes fold opens to the full notes', () => {
    const j = createJournal();
    recordCatch(j, 'hedgehog', 1);
    new JournalPanel(document.body).refresh(j);
    const more = document.querySelector('details.card-more') as HTMLDetailsElement;
    expect(more.querySelector('summary')!.textContent).toBe(PANEL_LABELS.cardMore);
    expect(PANEL_LABELS.cardMore).toBe('Field notes');
    // Space and Enter on the focused summary are the browser's to press: the game's catch key must
    // leave them alone (not cancel them, not queue a catch), or the fold never opens from a keyboard.
    const intent = new Controls(document.body).intent;
    const summary = more.querySelector('summary')!;
    for (const key of [' ', 'Enter']) {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      summary.dispatchEvent(ev);
      window.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
      expect(ev.defaultPrevented).toBe(false);
      expect(intent.catchPressed).toBe(false);
    }
    more.open = true;
    expect(more.open).toBe(true);
    expect(more.textContent).toContain(SPECIES_INFO.hedgehog.fieldNote);
    expect(more.textContent).toContain(SPECIES_INFO.hedgehog.behaviour);
    expect(more.textContent).toContain(SPECIES_INFO.hedgehog.status);
  });

  it('WILDTRAILS-T22 an open card stays open after a catch', async () => {
    const j = createJournal();
    recordCatch(j, 'hedgehog', 1);
    recordCatch(j, 'frog', 1);
    const p = new JournalPanel(document.body);
    p.refresh(j);
    const before = cardOf(SPECIES.hedgehog.displayName);
    const more = before.querySelector('details') as HTMLDetailsElement;
    const fired = toggled(more);
    more.open = true;
    await fired;
    recordCatch(j, 'hedgehog', 2); // the count changes -> the grid rebuilds
    p.refresh(j);
    expect(cardOf(SPECIES.hedgehog.displayName)).not.toBe(before);
    expect((cardOf(SPECIES.hedgehog.displayName).querySelector('details') as HTMLDetailsElement).open).toBe(true);
    expect((cardOf(SPECIES.frog.displayName).querySelector('details') as HTMLDetailsElement).open).toBe(false);
  });

  it('WILDTRAILS-T22 a journal card still holds every note', () => {
    const j = createJournal();
    recordCatch(j, 'hedgehog', 1);
    new JournalPanel(document.body).refresh(j);
    const card = cardOf(SPECIES.hedgehog.displayName);
    const text = card.textContent!;
    expect(text).toContain(head(SPECIES_INFO.hedgehog.fieldNote));
    expect(text).toContain(head(SPECIES_INFO.hedgehog.behaviour));
    expect(text).toContain(head(SPECIES.hedgehog.profile));
    expect(text).toContain(head(SPECIES_INFO.hedgehog.status));
    expect(card.querySelector('details .card-funfact')).not.toBeNull();
    expect(card.querySelector('details .card-status')).not.toBeNull();
  });

  it("WILDTRAILS-T22 a missing animal's slot still hides its name", () => {
    new JournalPanel(document.body).refresh(createJournal());
    const slot = document.querySelector('.journal-silhouette')!;
    expect(slot.querySelector('details')).toBeNull();
    expect(slot.querySelector('.card-name')!.textContent).toBe('???');
    expect(slot.querySelector('.card-fieldnote')).toBeNull();
    expect(document.querySelector('.journal-grid')!.textContent).not.toContain(SPECIES.hedgehog.displayName);
  });
});

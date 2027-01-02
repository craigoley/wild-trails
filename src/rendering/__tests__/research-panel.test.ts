// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResearchPanel } from '../ResearchPanel';
import { JournalPanel } from '../JournalPanel';
import { researchBannerMessages } from '../missionBanners';
import { createJournal, recordCatch } from '../../state/Journal';
import { startResearch, evaluateResearch } from '../../game/Research';
import { addCredits } from '../../game/Economy';
import { SPECIES_INFO } from '../../utils/constants';
import css from '../../style.css?raw';

const fireDown = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
const ev = (species: string, biome: string, phase: string) =>
  ({ species, biome, phase }) as Parameters<typeof evaluateResearch>[1];

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('ResearchPanel — clones the panel/scroll architecture (the #28/#30/#31 reuse)', () => {
  it('has the bounded scroll body with the list inside, and a ✕ in the FIXED header (not the scroll)', () => {
    const p = new ResearchPanel(document.body, vi.fn(), vi.fn());
    p.refresh(createJournal());
    expect(document.querySelector('.research-scroll > .research-list')).not.toBeNull();
    expect(document.querySelector('.research-header > .overlay-close')).not.toBeNull();
    expect(document.querySelector('.research-scroll .overlay-close')).toBeNull(); // ✕ never scrolls away
  });

  it('closes via the ✕ (overlayDismiss)', () => {
    const p = new ResearchPanel(document.body, vi.fn(), vi.fn());
    p.refresh(createJournal());
    p.setOpen(true);
    expect(p.isOpen()).toBe(true);
    fireDown(document.querySelector('.research-header .overlay-close')!);
    expect(p.isOpen()).toBe(false);
  });
});

describe('ResearchPanel — projects, Start, and state', () => {
  it('lists every project; a project starts on Start (spends credits via the callback)', () => {
    const j = createJournal();
    addCredits(j, 20);
    const onStart = vi.fn((id: string) => startResearch(j, id));
    const p = new ResearchPanel(document.body, onStart, vi.fn());
    p.refresh(j);
    // Grouped + focused: a fresh journal (only meadow accessed) shows the MEADOW projects
    // as cards; not-yet-accessed areas are collapsed (their internal projects hidden).
    expect(document.querySelectorAll('.research-row').length).toBe(2); // study-hedgehog + study-after-dark
    expect(document.body.textContent).toContain('Meadow'); // the area header (grouped by area)
    expect(document.body.textContent).not.toContain('The Open Tops'); // a highlands internal — hidden until reached

    // Start the first project (study-hedgehog, cost 8).
    const startBtn = document.querySelector('.research-row .shop-buy') as HTMLButtonElement;
    expect(startBtn.textContent).toContain('Start');
    fireDown(startBtn);
    expect(onStart).toHaveBeenCalledWith('study-hedgehog');
    expect(j.research['study-hedgehog'].started).toBe(true);
    expect(j.credits).toBe(12);
  });

  it('a knowledge-gated row shows BOTH the activity progress AND the mastery-challenge state (the #37 unify)', () => {
    const j = createJournal();
    addCredits(j, 50);
    startResearch(j, 'study-after-dark'); // knowledgeRequirement research-mouse-night (by play)
    for (let i = 0; i < 3; i++) evaluateResearch(j, ev('fieldmouse', 'meadow', 'night')); // activity 3/3
    const p = new ResearchPanel(document.body, vi.fn(), vi.fn());
    p.refresh(j);
    const row = [...document.querySelectorAll('.research-row')].find((r) => r.textContent!.includes('Nocturnal'))!;
    // The activity bar is shown (started)...
    expect(row.querySelector('.research-progress-fill')).not.toBeNull();
    // ...AND the mastery-challenge state is shown alongside it (pending, by play — never a silent gate).
    const knowledge = row.querySelector('.research-knowledge')!;
    expect(knowledge.textContent).toContain('The Night Shift'); // the challenge title
    expect(knowledge.classList.contains('done')).toBe(false); // not met yet
    expect(knowledge.textContent).toContain('by play'); // demonstrated, never bought (no timer/ETA)
  });
});

describe('researchBannerMessages — the catch-time nudge (reuses the Banner)', () => {
  it('a progress event shows "name — n/m"; completion shows "Research complete"; a non-match shows nothing', () => {
    const j = createJournal();
    addCredits(j, 20);
    startResearch(j, 'study-hedgehog');

    const r1 = evaluateResearch(j, ev('hedgehog', 'meadow', 'dusk')); // 1/3
    const m1 = researchBannerMessages(j, r1);
    expect(m1).toHaveLength(1);
    expect(m1[0].kind).toBe('research');
    expect(m1[0].text).toContain('1/3');

    evaluateResearch(j, ev('hedgehog', 'meadow', 'dusk'));
    const r3 = evaluateResearch(j, ev('hedgehog', 'meadow', 'dusk')); // 3/3 -> complete
    expect(researchBannerMessages(j, r3).some((m) => m.text.includes('Research complete'))).toBe(true);

    const r4 = evaluateResearch(j, ev('fieldmouse', 'meadow', 'day')); // non-qualifying
    expect(researchBannerMessages(j, r4)).toEqual([]);
  });
});

describe('R0b reward effect — completing a project reveals the deeper card layer (additive)', () => {
  it("the hedgehog's researchNote shows on its dex card ONLY after study-hedgehog completes", () => {
    const j = createJournal();
    recordCatch(j, 'hedgehog', 1); // found -> the card renders
    const note = SPECIES_INFO.hedgehog.researchNote!.slice(0, 30);

    const panel = new JournalPanel(document.body);
    panel.refresh(j);
    expect(document.querySelector('.card-research')).toBeNull(); // locked -> not shown
    expect(document.querySelector('.journal-grid')!.textContent).not.toContain(note);

    // Complete the project (by activity), then refresh the dex.
    addCredits(j, 20);
    startResearch(j, 'study-hedgehog');
    for (let i = 0; i < 3; i++) evaluateResearch(j, ev('hedgehog', 'meadow', 'dusk'));
    panel.refresh(j);

    expect(document.querySelector('.card-research')).not.toBeNull(); // now revealed
    expect(document.querySelector('.journal-grid')!.textContent).toContain(note);
  });
});

describe('ResearchPanel — by keyboard and screen reader', () => {
  it('WILDTRAILS-T3 a research button answers a click with no pointer press', () => {
    const j = createJournal();
    addCredits(j, 1000);
    const onStart = vi.fn((id: string) => startResearch(j, id));
    const p = new ResearchPanel(document.body, onStart, vi.fn());
    p.refresh(j);
    document.querySelector<HTMLButtonElement>('.research-list .shop-buy:enabled')!.click();
    expect(onStart).toHaveBeenCalledOnce();
  });
});

describe('ResearchPanel — fits a phone panel', () => {
  /** The declarations of the first top-level rule whose selector is exactly `selector`. */
  const rule = (selector: string, source = css): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(source);
    return m ? m[1] : '';
  };

  it('WILDTRAILS-T15 every research card fits a 390px-wide panel', () => {
    expect(rule('.research-list')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(rule('.research-row')).toMatch(/min-width:\s*0\s*;/);
    expect(css).toContain('width: min(520px, 94vw)'); // the panel keeps its width
  });

  it('WILDTRAILS-T15 a phone shows the whole research progress line', () => {
    const phone = /@media \(max-width: 600px\) \{\s*\.research-activity \{([^}]*)\}\s*\}/.exec(css);
    expect(phone).not.toBeNull();
    expect(phone![1]).toMatch(/white-space:\s*normal/);
    expect(rule('.research-activity')).toMatch(/white-space:\s*nowrap/); // wide screens keep one line
    expect(rule('.research-progress-label')).toMatch(/white-space:\s*nowrap/); // the bar's label is left alone
  });
});

describe('WILDTRAILS-T52 the waiting line on a research card', () => {
  const rowOf = (name: string) => [...document.querySelectorAll('.research-row')].find((r) => r.textContent!.includes(name));

  it('WILDTRAILS-T52 the waiting card says what it opens', () => {
    const j = createJournal();
    j.unlockedBiomes.push('woodland');
    const p = new ResearchPanel(document.body, (id) => startResearch(j, id), vi.fn());
    p.refresh(j);
    const row = rowOf('Pine Forest Access')!;
    expect(row).toBeTruthy();
    const line = row.querySelector('.research-waiting')!;
    expect(line.textContent).toBe('Opens the Pine Forest. Only catches after you start it count.');
    fireDown(row.querySelector('.shop-buy')!); // Start (cost 0)
    expect(j.research['unlock-the-pineforest'].started).toBe(true);
    expect(rowOf('Pine Forest Access')!.querySelector('.research-waiting')).toBeNull();
  });

  it('WILDTRAILS-T52 a study that opens no land has no waiting line', () => {
    const j = createJournal();
    const p = new ResearchPanel(document.body, vi.fn(), vi.fn());
    p.refresh(j);
    expect(rowOf('Hedgehog')).toBeTruthy();
    expect(document.querySelector('.research-waiting')).toBeNull(); // broke
    addCredits(j, 50);
    p.refresh(j);
    expect(document.querySelector('.research-waiting')).toBeNull(); // affordable
  });
});

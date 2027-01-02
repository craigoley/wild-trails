// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BaitPanel } from '../BaitPanel';
import { createBaitState } from '../../game/Bait';
import { BAIT_ORDER, type BaitId } from '../../utils/constants';

const fireDown = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
const all = (): BaitId[] => [...BAIT_ORDER];

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('BaitPanel — scroll architecture + close (matches the other panels)', () => {
  it('has the bounded scroll body with the list inside, and a ✕ in the fixed header', () => {
    const p = new BaitPanel(document.body, vi.fn());
    p.refresh(createBaitState(), () => true);
    expect(document.querySelector('.bait-scroll > .bait-select-list')).not.toBeNull();
    expect(document.querySelector('.bait-header > .overlay-close')).not.toBeNull();
    expect(document.querySelector('.bait-scroll .overlay-close')).toBeNull(); // ✕ never in the scroll
  });

  it('closes via the ✕ (overlayDismiss)', () => {
    const p = new BaitPanel(document.body, vi.fn());
    p.refresh(createBaitState(), () => true);
    p.setOpen(true);
    expect(p.isOpen()).toBe(true);
    fireDown(document.querySelector('.bait-header .overlay-close')!);
    expect(p.isOpen()).toBe(false);
  });
});

describe('BaitPanel — rows, selection, and the research gate', () => {
  it('renders one row per UNLOCKED bait (a gated bait is hidden until unlocked)', () => {
    const p = new BaitPanel(document.body, vi.fn());
    // Only the first three diets unlocked (fish gated) -> 3 rows.
    const unlocked = (id: BaitId) => id !== 'fish';
    p.refresh(createBaitState(), unlocked);
    expect(document.querySelectorAll('.bait-select-row').length).toBe(all().filter(unlocked).length);

    // Once fish unlocks, the 4th row appears.
    p.refresh(createBaitState(), () => true);
    expect(document.querySelectorAll('.bait-select-row').length).toBe(all().length);
  });

  it('highlights the selected bait and greys an empty one', () => {
    const bait = createBaitState();
    bait.selected = 'greens';
    bait.counts.seeds = 0; // empty -> non-selectable
    const p = new BaitPanel(document.body, vi.fn());
    p.refresh(bait, () => true);
    const rows = document.querySelectorAll('.bait-select-row');
    const seedsRow = rows[BAIT_ORDER.indexOf('seeds')];
    const greensRow = rows[BAIT_ORDER.indexOf('greens')];
    expect(greensRow.classList.contains('selected')).toBe(true);
    expect(seedsRow.classList.contains('empty')).toBe(true);
  });

  it('tapping a row SELECTS it (by index) and closes the panel — pick → deploy', () => {
    const onSelect = vi.fn();
    const p = new BaitPanel(document.body, onSelect);
    p.refresh(createBaitState(), () => true);
    p.setOpen(true);
    const insectsIdx = BAIT_ORDER.indexOf('insects');
    fireDown(document.querySelectorAll('.bait-select-row')[insectsIdx]);
    expect(onSelect).toHaveBeenCalledWith(insectsIdx);
    expect(p.isOpen()).toBe(false); // auto-closes so the next tap deploys
  });
});

describe('BaitPanel — by keyboard and screen reader', () => {
  it('WILDTRAILS-T3 a bait row answers a click with no pointer press', () => {
    const onSelect = vi.fn();
    const p = new BaitPanel(document.body, onSelect);
    p.refresh(createBaitState(), () => true);
    p.setOpen(true);
    document.querySelectorAll<HTMLButtonElement>('.bait-select-row')[1].click();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(1);
    expect(p.isOpen()).toBe(false);
  });
});

describe('WILDTRAILS-T54 the bait panel says where to buy more', () => {
  it('shows the line above the rows, inside the scroll body', () => {
    const p = new BaitPanel(document.body, vi.fn());
    p.refresh(createBaitState(), () => true, 'Buy more at the Field Supply, the wooden hut in the Meadow. Go right.');
    const help = document.querySelector('.bait-scroll > .bait-help') as HTMLElement;
    expect(help.textContent).toContain('Field Supply');
    expect(help.style.display).not.toBe('none');
    const list = document.querySelector('.bait-scroll > .bait-select-list')!;
    expect(help.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelectorAll('.bait-select-row').length).toBeGreaterThan(0);
  });

  it('shows no line without a text, and drops an old one', () => {
    const p = new BaitPanel(document.body, vi.fn());
    p.refresh(createBaitState(), () => true, 'Buy more here.');
    p.refresh(createBaitState(), () => true);
    const help = document.querySelector('.bait-help') as HTMLElement;
    expect(help.textContent).toBe('');
    expect(help.style.display).toBe('none');
  });
});

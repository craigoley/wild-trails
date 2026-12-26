// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DetailSheet } from '../DetailSheet';
import { TargetChip } from '../TargetChip';
import { createJournal } from '../../state/Journal';
import { BAIT_DISPLAY, BIOMES, MISSION_ORDER, MISSIONS } from '../../utils/constants';
import { speciesForChallenge } from '../../game/catchTarget';
import { SPECIES } from '../../utils/constants';

/**
 * §chip-detail — the bottom sheet (DOM) + the chip tap target. Pins: the sheet renders the lead + the
 * three sections, opens/closes via the dismissal paths (handle / scrim / Escape), and the chip fires its
 * tap callback on pointerdown (additive — the roam handler is untouched). The LOOK is Craig's device gate.
 */

beforeEach(() => {
  document.body.innerHTML = '';
});

/** The first mission that needs ONE species — its sheet still names and pictures that species. */
const trackedId = MISSION_ORDER.find(
  (id) => MISSIONS[id].requirement.kind !== 'catch-in-biome' && MISSIONS[id].requirement.kind !== 'catch-in-timephase',
)!;
const overlay = () => document.querySelector('.detail-overlay') as HTMLElement;
const sheetText = () => document.querySelector('.detail-sheet')?.textContent ?? '';

describe('DetailSheet — the bottom-sheet detail card', () => {
  it('opens for the tracked mission, rendering the LEAD + WHERE / HOW / WHY sections', () => {
    const s = new DetailSheet(document.body);
    s.openFor(trackedId, createJournal());
    expect(s.isOpen()).toBe(true);
    expect(overlay().style.display).toBe('flex'); // a partial overlay (the world shows above the scrim)
    expect(document.querySelector('.detail-lead')).not.toBeNull();
    expect(document.querySelectorAll('.detail-section').length).toBe(3); // WHERE / HOW / WHY
    const text = sheetText();
    expect(text).toContain('Where');
    expect(text).toContain('How');
    expect(text).toContain('Why');
    expect(text).toContain(SPECIES[speciesForChallenge(MISSIONS[trackedId].requirement)].displayName);
    expect(text).toContain(MISSIONS[trackedId].title); // the tracked goal
  });

  it('has obvious dismissal — a drag-handle, a scrim tap, and Escape (never a trap)', () => {
    const s = new DetailSheet(document.body);

    // drag-handle tap
    s.openFor(trackedId, createJournal());
    (document.querySelector('.detail-handle') as HTMLElement).dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(s.isOpen()).toBe(false);

    // scrim (the overlay root) tap
    s.openFor(trackedId, createJournal());
    const root = overlay();
    const ev = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(ev, 'target', { value: root }); // a press on the scrim itself, not the sheet
    root.dispatchEvent(ev);
    expect(s.isOpen()).toBe(false);

    // Escape
    s.openFor(trackedId, createJournal());
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(s.isOpen()).toBe(false);
  });

  it('is hidden until opened (display:none), so it never blocks play passively', () => {
    new DetailSheet(document.body);
    expect(overlay().style.display).toBe('none');
  });
});

describe('DetailSheet — a mission any animal counts for', () => {
  it("WILDTRAILS-T41 the dawn mission's sheet keeps the hidden animal's name out", () => {
    const s = new DetailSheet(document.body);
    s.openFor('meadow-dawn', createJournal());
    const standIn = SPECIES[speciesForChallenge(MISSIONS['meadow-dawn'].requirement)].displayName;
    const sheet = document.querySelector('.detail-sheet') as HTMLElement;
    expect(document.querySelector('.detail-name')!.textContent).toBe('Any animal');
    expect(sheet.querySelector('[role="img"]')).toBeNull(); // no species portrait
    expect(sheet.textContent).not.toContain('Bait with');
    expect(sheet.textContent).not.toContain(standIn);
    for (const el of Array.from(sheet.querySelectorAll('[aria-label]'))) {
      expect(el.getAttribute('aria-label')).not.toContain(standIn);
    }
  });

  it("WILDTRAILS-T41 the land mission's sheet says Any animal and names the land", () => {
    const s = new DetailSheet(document.body);
    s.openFor('meadow-survey', createJournal());
    const standIn = SPECIES[speciesForChallenge(MISSIONS['meadow-survey'].requirement)].displayName;
    const text = sheetText();
    expect(text).toContain('Any animal');
    expect(text).toContain(BIOMES.meadow.displayName);
    expect(text).not.toContain(standIn);
    expect(document.querySelectorAll('.detail-section').length).toBe(3);
  });

  it("WILDTRAILS-T41 a species mission's sheet still names its species and its bait", () => {
    const s = new DetailSheet(document.body);
    s.openFor(trackedId, createJournal());
    const def = SPECIES[speciesForChallenge(MISSIONS[trackedId].requirement)];
    const text = sheetText();
    expect(text).toContain(def.displayName);
    expect(text).toContain('Bait with');
    expect(text).toContain(BAIT_DISPLAY[def.bait].label);
    expect(text).toContain(BIOMES[def.biome].displayName);
    expect(document.querySelector('.detail-lead [role="img"]')?.getAttribute('aria-label')).toBe(def.displayName);
  });

  it("WILDTRAILS-T41 every mission's sheet still shows its tracked goal", () => {
    const s = new DetailSheet(document.body);
    for (const id of MISSION_ORDER) {
      s.openFor(id, createJournal());
      const text = sheetText();
      const m = MISSIONS[id];
      expect(text).toContain(m.title);
      expect(text).toContain(`0/${m.requirement.count}`);
      expect(text).toContain(`+${m.rewardPoints} pts`);
    }
  });

  it('WILDTRAILS-T41 the any-animal sheet still closes by its handle, a scrim tap and Escape', () => {
    const s = new DetailSheet(document.body);
    const j = createJournal();

    s.openFor('meadow-dawn', j);
    (document.querySelector('.detail-handle') as HTMLElement).dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(s.isOpen()).toBe(false);

    s.openFor('meadow-dawn', j);
    const root = overlay();
    const ev = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(ev, 'target', { value: root });
    root.dispatchEvent(ev);
    expect(s.isOpen()).toBe(false);

    s.openFor('meadow-dawn', j);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(s.isOpen()).toBe(false);
  });
});

describe('TargetChip — the tap target (additive; no roam change)', () => {
  it('fires its onTap on pointerdown (the chip becomes the hit target)', () => {
    const chip = new TargetChip(document.body);
    const onTap = vi.fn();
    chip.setOnTap(onTap);
    const el = document.querySelector('.hud-target') as HTMLElement;
    el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('exposes a button role for the tap affordance', () => {
    new TargetChip(document.body);
    const el = document.querySelector('.hud-target') as HTMLElement;
    expect(el.tagName).toBe('BUTTON'); // a real one: it takes the focus and answers keys
  });
});

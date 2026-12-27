// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JournalPanel } from '../JournalPanel';
import { createJournal, recordCatch } from '../../state/Journal';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from '../../utils/constants';

/** The journal shows the animal itself, as the missions do, and draws only the animals of the lands that are open. */

beforeEach(() => {
  document.body.innerHTML = '';
});

const portraitOf = (id: SpeciesId) =>
  document.querySelector<HTMLElement>(`.card-portrait[data-species="${id}"] .species-thumb`);

function fullJournal() {
  const j = createJournal();
  for (const id of SPECIES_ORDER) recordCatch(j, id, 0);
  return j;
}

describe('journal portraits', () => {
  it('a recorded animal shows its portrait, and its colour until there is one', () => {
    const j = createJournal();
    recordCatch(j, 'fieldmouse', 0);
    const panel = new JournalPanel(document.body);
    panel.refresh(j);
    expect(portraitOf('fieldmouse')!.classList.contains('species-thumb--swatch')).toBe(true);
    panel.setThumbnails((id) => `data:${id}`);
    expect(portraitOf('fieldmouse')!.style.backgroundImage).toContain('data:fieldmouse');
    // an animal that is not recorded yet shows no portrait, so its page keeps the surprise
    expect(document.querySelectorAll('.card-portrait').length).toBe(1);
  });

  it('a full journal draws only the animals of the open land', () => {
    const panel = new JournalPanel(document.body);
    panel.refresh(fullJournal());
    const thumb = vi.fn((id: SpeciesId): string => `data:${id}`);
    panel.setThumbnails(thumb);
    panel.showLand('cave');
    const drawn = new Set(thumb.mock.calls.map(([id]) => SPECIES[id].biome));
    expect([...drawn].sort()).toEqual(['cave', 'meadow']); // the Meadow is open until the panel is shown
    expect(portraitOf('fieldmouse')!.style.backgroundImage).toContain('data:fieldmouse');
    const woodland = SPECIES_ORDER.find((id) => SPECIES[id].biome === 'woodland')!;
    expect(portraitOf(woodland)).toBeNull();
  });
});

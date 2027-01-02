// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createJournal, isFound, loadJournal, recordCatch, saveJournal } from '../../state/Journal';
import { BANNER, FIND_CARD, SPECIES, SPECIES_ORDER } from '../../utils/constants';
import { readingSec } from '../../utils/reading';
import { Banner } from '../Banner';
import { FindCard } from '../FindCard';

const words = (n: number): string => Array(n).fill('word').join(' ');

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.className = '';
  localStorage.clear();
});

describe('The time of the card for a new animal', () => {
  it('stays until its fact can be read, for every animal', () => {
    for (const species of SPECIES_ORDER) {
      const card = new FindCard(document.body);
      const sec = readingSec(SPECIES[species].profile);
      card.show(species, null, 1, 60);
      card.tick(sec - 0.01);
      expect(card.isOpen).toBe(true);
      card.tick(0.02);
      expect(card.isOpen).toBe(false);
    }
  });

  it('gives a longer text more time', () => {
    expect(readingSec(words(22))).toBeCloseTo(7.5);
    expect(readingSec(words(44))).toBeCloseTo(13);
  });

  it('makes room as soon as the next try starts', () => {
    const card = new FindCard(document.body);
    card.show('hedgehog', null, 1, 60);
    card.dismiss();
    expect(card.isOpen).toBe(true);
    card.tick(FIND_CARD.fadeSec);
    expect(card.isOpen).toBe(false);
    expect(document.body.classList.contains('find-card-open')).toBe(false);
  });

  it('an animal in a saved journal is not new after a reload', () => {
    const journal = createJournal();
    expect(isFound(journal, 'hedgehog')).toBe(false);
    recordCatch(journal, 'hedgehog', 1);
    saveJournal(journal);
    expect(isFound(loadJournal(), 'hedgehog')).toBe(true);
  });
});

describe('A banner that has to wait', () => {
  it('WILDTRAILS-T32 a hint under an open panel keeps its time', () => {
    const banner = new Banner(document.body);
    const el = document.body.querySelector<HTMLDivElement>('.hud-banner')!;
    const text = 'Look for the grass forager at night over seed bait.';
    const remaining = BANNER.fadeSec / 2;
    banner.enqueue(text, 'hint');
    banner.tick(readingSec(text) - remaining);
    const opacity = el.style.opacity;
    expect(Number(opacity)).toBeCloseTo(0.5);

    banner.tick(60, false, true);
    expect(banner.visible).toBe(true);
    expect(banner.text).toBe(text);
    expect(el.style.opacity).toBe(opacity);

    banner.tick(remaining - 0.01);
    expect(banner.visible).toBe(true);
    expect(Number(el.style.opacity)).toBeLessThan(Number(opacity));
    banner.tick(0.02);
    expect(banner.visible).toBe(false);
  });

  it('WILDTRAILS-T32 the queue waits while a panel is open', () => {
    const banner = new Banner(document.body);
    const first = 'Mission complete: Meadow Survey';
    const next = 'New area unlocked: Woodland!';
    banner.enqueue(first, 'mission');
    banner.enqueue(next, 'unlock');
    banner.tick(60, false, true);
    expect(banner.visible).toBe(false);
    expect(banner.text).toBe('');

    banner.tick(BANNER.missionSec - 0.01);
    expect(banner.text).toBe(first);
    banner.tick(60, false, true);
    banner.tick(60, false, true);
    expect(banner.visible).toBe(true);
    expect(banner.text).toBe(first);

    banner.tick(0.02);
    banner.tick(0.01);
    expect(banner.visible).toBe(true);
    expect(banner.text).toBe(next);
  });

  it('WILDTRAILS-T32 a waiting banner is still hidden and keeps its time', () => {
    const banner = new Banner(document.body);
    const text = words(20);
    banner.enqueue(text, 'hint');
    banner.tick(60, true);
    expect(banner.visible).toBe(false);
    banner.tick(readingSec(text) - 0.01);
    expect(banner.visible).toBe(true);
    banner.tick(60, true, true);
    expect(banner.visible).toBe(false);
    banner.tick(60, false, true);
    expect(banner.visible).toBe(false);
    banner.tick(0.005);
    expect(banner.visible).toBe(true);
    banner.tick(0.01);
    expect(banner.visible).toBe(false);
  });

  it('a hint makes room for the next try, and good news stays', () => {
    const banner = new Banner(document.body);
    banner.enqueue('New area unlocked: Woodland!', 'unlock');
    banner.enqueue(words(20), 'hint');
    banner.tick(0.01);
    banner.dismissHint();
    banner.tick(1);
    expect(banner.text).toContain('Woodland');
    expect(banner.visible).toBe(true);
    banner.tick(60);
    banner.tick(0.01);
    expect(banner.visible).toBe(true);
    banner.dismissHint();
    banner.tick(1);
    expect(banner.visible).toBe(false);
  });

  it('WILDTRAILS-T44 a newer clue takes the place of a waiting one', () => {
    const banner = new Banner(document.body);
    const onScreen = 'Come back to the meadow after dark.';
    const waiting = 'Look for the meadow grazer at dawn.';
    const newest = 'Set out insect bait for the meadow insectivore.';
    banner.enqueue(onScreen, 'hint');
    banner.tick(0);
    banner.enqueue(waiting, 'hint');
    banner.enqueue(newest, 'hint');

    banner.tick(readingSec(onScreen) / 2);
    expect(banner.visible).toBe(true);
    expect(banner.text).toBe(onScreen);

    banner.tick(readingSec(onScreen) / 2);
    banner.tick(0);
    expect(banner.visible).toBe(true);
    expect(banner.text).toBe(newest);

    banner.tick(readingSec(newest));
    banner.tick(0);
    expect(banner.visible).toBe(false);
  });

  it('WILDTRAILS-T44 good news is never dropped for a clue', () => {
    const banner = new Banner(document.body);
    const mission = 'Mission complete: Meadow Survey';
    const unlock = 'New area unlocked: Woodland!';
    const research = 'Research complete: Nocturnal Field Study';
    const newest = 'Come back to the meadow after dark.';
    banner.enqueue('Look for the meadow grazer at dawn.', 'hint');
    banner.enqueue(mission, 'mission');
    banner.enqueue(unlock, 'unlock');
    banner.enqueue('Set out insect bait for the meadow insectivore.', 'hint');
    banner.enqueue(research, 'research');
    banner.enqueue(newest, 'hint');

    for (const [text, sec] of [
      [mission, BANNER.missionSec],
      [unlock, BANNER.unlockSec],
      [research, BANNER.missionSec],
      [newest, readingSec(newest)],
    ] as const) {
      banner.tick(0);
      expect(banner.visible).toBe(true);
      expect(banner.text).toBe(text);
      banner.tick(sec);
    }
    banner.tick(0);
    expect(banner.visible).toBe(false);
  });
});

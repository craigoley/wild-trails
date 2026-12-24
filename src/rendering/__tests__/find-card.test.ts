// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createJournal, isFound, loadJournal, recordCatch, saveJournal } from '../../state/Journal';
import { FIND_CARD, SPECIES, SPECIES_ORDER } from '../../utils/constants';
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
  it('is out of sight while "Got it!" shows, and then has all its time', () => {
    const banner = new Banner(document.body);
    const text = words(20);
    banner.enqueue(text, 'hint');
    banner.tick(60, true);
    expect(banner.visible).toBe(false);
    banner.tick(readingSec(text) - 0.01);
    expect(banner.visible).toBe(true);
    banner.tick(60, true);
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
});

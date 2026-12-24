/**
 * The card for an animal that is new in the journal: its portrait, its name and one true thing about it. It shows at the
 * moment of the catch, takes no input and stops nothing, because the fact is the reward (roadmap 3).
 */

import { FIND_CARD, SPECIES, type SpeciesId } from '../utils/constants';
import { clamp } from '../utils/math';
import { readingSec } from '../utils/reading';
import { speciesThumbHtml } from './speciesPortrait';

/** PURE. The words and the portrait. Everything in it is from our own constants. */
export function findCardHtml(species: SpeciesId, url: string | null, found: number, total: number): string {
  const def = SPECIES[species];
  return (
    speciesThumbHtml(species, url) +
    `<span class="find-card-text"><span class="find-card-new">New in your journal: ${found} of ${total}</span>` +
    `<strong class="find-card-name">${def.displayName}</strong><span class="find-card-fact">${def.profile}</span></span>`
  );
}

export class FindCard {
  private readonly el = document.createElement('div');
  private left = 0;

  constructor(container: HTMLElement) {
    this.el.className = 'find-card';
    this.el.setAttribute('role', 'status'); // a screen reader says it when it appears
    this.el.style.display = 'none';
    container.appendChild(this.el);
  }

  show(species: SpeciesId, url: string | null, found: number, total: number): void {
    this.el.innerHTML = findCardHtml(species, url, found, total);
    this.el.style.display = '';
    this.el.style.opacity = '1';
    this.left = readingSec(SPECIES[species].profile);
    document.body.classList.add('find-card-open'); // the card says it, so "Got it!" stays away
  }

  /** The next try has begun, so the card makes room for it. */
  dismiss(): void {
    this.left = Math.min(this.left, FIND_CARD.fadeSec);
  }

  /** While it shows, the banners and the first hints wait for their turn. */
  get isOpen(): boolean {
    return this.left > 0;
  }

  tick(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    this.el.style.opacity = String(clamp(this.left / FIND_CARD.fadeSec, 0, 1));
    if (this.left > 0) return;
    this.el.style.display = 'none';
    document.body.classList.remove('find-card-open');
  }
}

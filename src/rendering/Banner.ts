/**
 * A transient on-screen banner for boundary events (mission complete / biome
 * unlock) — the player-facing feedback the missions pipeline was missing. Reuses
 * the existing fade-notice pattern (a single element, opacity-faded over a
 * timer), but main-owned, with a QUEUE so a completion + its unlock both land
 * (shown back to back rather than clobbering each other). READS nothing from the
 * sim; main pushes messages + ticks the fade. DOM lives here in the rendering
 * layer, never in src/game/.
 */

import { BANNER } from '../utils/constants';
import { clamp } from '../utils/math';
import { readingSec } from '../utils/reading';
import type { BannerKind } from './missionBanners';

interface QueuedBanner {
  text: string;
  kind: BannerKind;
  sec: number;
}

export class Banner {
  private readonly el: HTMLDivElement;
  private readonly queue: QueuedBanner[] = [];
  private remaining = 0;
  private kind: BannerKind = 'mission';

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'hud-banner';
    this.el.style.opacity = '0';
    this.el.style.display = 'none';
    container.appendChild(this.el);
  }

  /** Queue a banner, replacing any waiting clues when a new clue arrives. */
  enqueue(text: string, kind: BannerKind): void {
    if (kind === 'hint') {
      for (let i = this.queue.length - 1; i >= 0; i--) {
        if (this.queue[i].kind === 'hint') this.queue.splice(i, 1);
      }
    }
    const sec = kind === 'hint' ? readingSec(text) : kind === 'unlock' ? BANNER.unlockSec : BANNER.missionSec;
    this.queue.push({ text, kind, sec });
  }

  /** Advance the banner clock by `dt` seconds, fading the message before showing the next.
   *  `waits` hides the banner and pauses the clock. `holds` freezes the current display and clock. */
  tick(dt: number, waits = false, holds = false): void {
    if (waits) {
      this.el.style.visibility = 'hidden';
      return;
    }
    if (holds) return;
    this.el.style.visibility = '';
    if (this.remaining <= 0) {
      const next = this.queue.shift();
      if (!next) {
        if (this.el.style.display !== 'none') {
          this.el.style.opacity = '0';
          this.el.style.display = 'none';
        }
        return;
      }
      this.el.textContent = next.text;
      this.el.className = `hud-banner banner-${next.kind}`;
      this.el.style.display = 'block';
      this.remaining = next.sec;
      this.kind = next.kind;
    }

    this.remaining -= dt;
    // Full opacity, fading out over the last BANNER.fadeSec.
    this.el.style.opacity = String(clamp(this.remaining / BANNER.fadeSec, 0, 1));
    if (this.remaining <= 0 && this.queue.length === 0) {
      this.el.style.display = 'none';
    }
  }

  /** The next try has begun, so a long hint makes room for it. */
  dismissHint(): void {
    if (this.kind === 'hint') this.remaining = Math.min(this.remaining, BANNER.fadeSec);
  }

  /** Whether a banner is currently visible (for tests / coordination). */
  get visible(): boolean {
    return this.el.style.display !== 'none' && this.el.style.visibility !== 'hidden';
  }

  /** The current banner text (for tests). */
  get text(): string {
    return this.el.textContent ?? '';
  }
}

/**
 * §HUD catch-target (ii) — the play-screen TARGET CHIP. ONE quiet element (the slice-(i) thumbnail + a
 * tight "name · p/c" count), tucked in the top-left passive stack so it reads as an objective label, not
 * HUD soup. ⚠️ Contextual: hidden when there's no tracked target (and CSS hides it when a panel is open —
 * the #32 body.modal-open pattern). It PULSES (the `is-near` class) when the tracked species is near.
 * READS the resolved target; never mutates state. Rebuilds its DOM only when the target/count changes
 * (the per-frame `is-near` toggle is idempotent + cheap — no per-frame DOM churn, no alloc).
 */

import { onPress } from '../utils/press';
import { SPECIES } from '../utils/constants';
import { speciesThumbHtml } from './speciesPortrait';
import { whereWhenLine, type CatchTarget, type TargetWhereWhen } from '../game/catchTarget';

export class TargetChip {
  private readonly el: HTMLButtonElement;
  private sig = '';
  /** §chip-detail — the tap handler (opens the detail sheet). The chip is `pointer-events: auto` (CSS),
   *  so a touch TARGETS the chip — the canvas-only roam guard (isRoamTouchTarget) skips it, so the tap
   *  is purely additive and never disturbs the drag-to-roam gesture. Default no-op until wired. */
  private onTap: () => void = () => {};

  constructor(container: HTMLElement) {
    this.el = document.createElement('button');
    this.el.className = 'hud-target';
    this.el.style.display = 'none';
    this.el.setAttribute('aria-label', 'Show target details');
    // stopPropagation mirrors the button pattern (the roam handler already ignores a non-canvas target — this is belt-and-braces).
    onPress(this.el, () => {
      this.onTap();
    });
    this.el.addEventListener('touchstart', (e) => e.stopPropagation());
    container.appendChild(this.el);
  }

  /** §chip-detail — wire the tap-to-open-detail-sheet callback (the boundary opens the sheet). */
  setOnTap(onTap: () => void): void {
    this.onTap = onTap;
  }

  /** Show the tracked target (portrait + name · p/c), or hide when null. `near` toggles the pulse. */
  update(target: CatchTarget | null, thumbUrl: string | null, near: boolean, ww: TargetWhereWhen | null = null): void {
    if (!target) {
      if (this.sig !== '') {
        this.el.style.display = 'none';
        this.el.classList.remove('is-near');
        this.el.setAttribute('aria-label', 'Show target details');
        this.sig = '';
      }
      return;
    }
    const sig = `${target.species}|${target.progress}/${target.count}|${thumbUrl ? 1 : 0}|${ww?.where ?? ''}|${ww?.when ?? ''}`;
    if (sig !== this.sig) {
      this.sig = sig;
      const def = SPECIES[target.species];
      const line = whereWhenLine(ww);
      this.el.innerHTML =
        speciesThumbHtml(target.species, thumbUrl) +
        `<span class="hud-target-text">` +
        `<span class="hud-target-name">${def.displayName}</span>` +
        `<span class="hud-target-count">${target.progress}/${target.count}</span>` +
        (line ? `<span class="hud-target-where">${line}</span>` : '') +
        `</span>`;
      this.el.setAttribute(
        'aria-label',
        `${def.displayName}, ${target.progress} of ${target.count}, ${line ? line + '. ' : ''}Show target details`,
      );
      this.el.style.display = '';
    }
    this.el.classList.toggle('is-near', near); // the gentle "there it is" pulse
  }
}

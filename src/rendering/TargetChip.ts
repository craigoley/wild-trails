/**
 * §HUD catch-target (ii) — the play-screen TARGET CHIP. ONE quiet element (the slice-(i) thumbnail + a
 * tight "name · p/c" count), tucked in the top-left passive stack so it reads as an objective label, not
 * HUD soup. ⚠️ Contextual: hidden when there's no tracked target (and CSS hides it when a panel is open —
 * the #32 body.modal-open pattern). It PULSES (the `is-near` class) when the tracked species is near.
 * READS the resolved target; never mutates state. Rebuilds its DOM only when the target/count changes
 * (the per-frame `is-near` toggle is idempotent + cheap — no per-frame DOM churn, no alloc).
 */

import { onPress } from '../utils/press';
import { speciesThumbHtml } from './speciesPortrait';
import { ICON_WAY } from './icons';
import { TARGET_CHIP } from '../utils/constants';
import { chipName, whereWhenLine, type CatchTarget, type TargetWhereWhen } from '../game/catchTarget';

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
  update(target: CatchTarget | null, thumbUrl: string | null, near: boolean, ww: TargetWhereWhen | null = null, way: number | null = null): void {
    if (!target) {
      if (this.sig !== '') {
        this.el.style.display = 'none';
        this.el.classList.remove('is-near');
        this.el.setAttribute('aria-label', 'Show target details');
        this.sig = '';
      }
      return;
    }
    const sig = `${target.species}|${target.anyAnimal ? 1 : 0}|${target.newAnimal ? 1 : 0}|${target.progress}/${target.count}|${thumbUrl ? 1 : 0}|${ww?.where ?? ''}|${ww?.when ?? ''}|${way ?? ''}`;
    if (sig !== this.sig) {
      this.sig = sig;
      const name = chipName(target);
      const line = whereWhenLine(ww);
      // Any animal counts, or a missing animal is wanted → no one animal's picture (the stand-in would contradict the name).
      const noPortrait = !!target.anyAnimal || !!target.newAnimal;
      this.el.classList.toggle('is-any', noPortrait);
      const wayIndex = way === null ? null : ((Math.round(way) % 8) + 8) % 8;
      const wayLabel = wayIndex === null ? '' : TARGET_CHIP.ways[wayIndex];
      const goWords = wayIndex === null ? '' : `Go ${wayLabel}. `;
      const recorded = target.newAnimal ? ` ${TARGET_CHIP.recorded}` : '';
      this.el.innerHTML =
        (noPortrait ? '' : speciesThumbHtml(target.species, thumbUrl)) +
        `<span class="hud-target-text">` +
        `<span class="hud-target-name">${name}</span>` +
        `<span class="hud-target-row">` +
        `<span class="hud-target-count">${target.progress}/${target.count}${recorded}</span>` +
        (wayIndex !== null
          ? `<span class="hud-target-way" style="transform: rotate(${wayIndex * 45}deg)">${ICON_WAY}</span>`
          : '') +
        `</span>` +
        (line ? `<span class="hud-target-where">${line}</span>` : '') +
        `</span>`;
      this.el.setAttribute(
        'aria-label',
        target.newAnimal
          ? `${name}, ${target.progress} of ${target.count} ${TARGET_CHIP.recorded}, ${line ? line + '. ' : ''}${goWords}Open the field journal`
          : `${name}, ${target.progress} of ${target.count}, ${line ? line + '. ' : ''}${goWords}Show target details`,
      );
      this.el.style.display = '';
    }
    this.el.classList.toggle('is-near', near); // the gentle "there it is" pulse
  }
}

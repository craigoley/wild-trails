import { PRESS } from './constants';

/**
 * One way to press a button, for a finger, a mouse, a key and a screen reader.
 *
 * A finger or a mouse sends `pointerdown`, and the button answers at once. A key or a screen reader sends only a
 * `click`. The browser also sends a `click` after each tap, and it can land on another button when the tap has closed
 * a panel. So a click that closely follows any pointer event is part of a tap, and it is left alone.
 */
let lastPointer = -Infinity;
let watching = false;

function notePointer(e: Event): void {
  lastPointer = e.timeStamp;
}

function watchPointer(): void {
  if (watching) return;
  watching = true;
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(type, notePointer, true);
}

/** A key press gives a click with a detail of 0, whatever the pointer has just done. */
function belongsToTap(e: MouseEvent): boolean {
  return e.detail !== 0 && e.timeStamp - lastPointer < PRESS.clickAfterTapMs;
}

export function onPress(el: HTMLElement, run: (e: Event) => void): void {
  watchPointer();
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    run(e);
  });
  el.addEventListener('click', (e) => {
    if (!belongsToTap(e)) run(e);
  });
}

/**
 * Draw a list again without losing a key user's place in it.
 *
 * A press on a price or a research button draws the whole list again, so the button that had the focus is taken out
 * and the focus falls back to the page. When the focus is on a button in `list`, note its place among the buttons,
 * run `redraw`, and focus the button at the same place. When that one can no longer be pressed, focus the nearest
 * button that can. When the focus is anywhere else (a tap never gives a button the focus), only run `redraw`.
 */
export function keepFocus(list: HTMLElement, redraw: () => void): void {
  const active = document.activeElement;
  const had = active instanceof HTMLElement && active.tagName === 'BUTTON' && list.contains(active) ? active : null;
  const place = had ? Array.from(list.querySelectorAll('button')).indexOf(had as HTMLButtonElement) : -1;
  redraw();
  if (!had || place < 0) return;
  if (had.isConnected && !(had as HTMLButtonElement).disabled) return; // the redraw left it alone
  const buttons = Array.from(list.querySelectorAll('button'));
  let best: HTMLButtonElement | null = null;
  for (let i = 0; i < buttons.length; i++) {
    if (buttons[i].disabled) continue;
    if (best === null || Math.abs(i - place) < Math.abs(buttons.indexOf(best) - place)) best = buttons[i];
  }
  best?.focus();
}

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

/**
 * The `modal-open` body flag (mobile layering fix). While ANY overlay panel is open,
 * the gameplay HUD (bait tray + action buttons + top-right toggles + joystick) is
 * hidden via CSS — it otherwise bled through the translucent journal/mission backdrop
 * AND stayed interactive behind the modal (a stray touch could hit CATCH/BAIT).
 *
 * Driven by POLLING the panels' open state from the main loop, not by the open/close
 * call sites — so it clears correctly on EVERY close path (✕ / backdrop / Escape /
 * programmatic), since all of them end with the panel reporting isOpen() === false.
 * Generalizes to any overlay (win screen, future panels) with no per-panel CSS.
 */
export function syncModalOpenClass(anyOpen: boolean, body: HTMLElement = document.body): void {
  body.classList.toggle('modal-open', anyOpen);
}

const OVERLAY_SELECTOR = '[class$="-overlay"]';

/**
 * Keyboard and screen-reader focus for the overlay panels. `modal-open` hides the HUD, so the
 * button that opened a panel loses the focus to the page; opening a panel therefore moves the
 * focus to its ✕ button, and closing it gives the focus back to what had it.
 *
 * A browser may already have moved `document.activeElement` to body by the time `sync(true)`
 * runs (the remembered element is hidden by then), so a `focusin` listener keeps the last
 * focused element that is not inside an overlay.
 */
export class ModalFocus {
  private lastOutside: HTMLElement | null = null;
  private remembered: HTMLElement | null = null;

  private readonly doc: Document;

  constructor(doc: Document = document) {
    this.doc = doc;
    doc.addEventListener('focusin', (e) => {
      const t = e.target;
      if (t instanceof HTMLElement && !t.closest(OVERLAY_SELECTOR)) this.lastOutside = t;
    });
  }

  sync(open: boolean): void {
    if (open) {
      const active = this.doc.activeElement;
      this.remembered =
        active instanceof HTMLElement && active !== this.doc.body && !active.closest(OVERLAY_SELECTOR)
          ? active
          : this.lastOutside;
      for (const btn of Array.from(this.doc.querySelectorAll<HTMLElement>(`${OVERLAY_SELECTOR} .overlay-close`))) {
        const overlay = btn.closest<HTMLElement>(OVERLAY_SELECTOR);
        if (overlay && overlay.style.display !== 'none') {
          btn.focus();
          return;
        }
      }
      return;
    }
    const back = this.remembered;
    this.remembered = null;
    this.lastOutside = null;
    if (back && back.isConnected) {
      back.focus();
      return;
    }
    // Nothing to give the focus back to: do not leave it on the now-hidden ✕.
    const active = this.doc.activeElement;
    if (active instanceof HTMLElement && active.closest(OVERLAY_SELECTOR)) active.blur();
  }
}

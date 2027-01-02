import { PANEL_SCROLL } from '../utils/constants';
import { onPress } from '../utils/press';

/**
 * Standard modal-dismiss affordances for a full-screen overlay, so a panel is
 * never a soft-trap. Wires THREE close paths onto an overlay:
 *   - a ✕ button in the panel (top-right),
 *   - a backdrop tap (a press on the overlay OUTSIDE the panel),
 *   - the Escape key (only when this overlay is open).
 * Together with the panel's existing open TOGGLE (J / M), that's touch parity
 * (✕ + backdrop) AND keyboard parity (Escape + the toggle). DOM-only — lives in
 * the rendering layer, never in src/game/.
 *
 * Arrow and page keys scroll the open panel's list while focus is outside it.
 *
 * The caller owns the open STATE; this only makes the close TRANSITIONS reachable
 * via `isOpen` (read) + `close` (which should set the state to closed).
 */
export function addOverlayDismiss(
  root: HTMLElement,
  panel: HTMLElement,
  isOpen: () => boolean,
  close: () => void,
  /** Where the ✕ mounts — pass a NON-scrolling header so the close target never
   *  scrolls away on touch (Plan #7/#16 follow-up). Defaults to the panel. */
  mount: HTMLElement = panel,
): void {
  // ✕ close button — a ≥44px tap target (Apple HIG minimum) in the mount element.
  const x = document.createElement('button');
  x.className = 'overlay-close';
  x.setAttribute('aria-label', 'Close');
  x.textContent = '✕';
  // stopPropagation: the press must not reach the backdrop.
  onPress(x, (e) => {
    e.stopPropagation();
    close();
  });
  mount.appendChild(x);

  // Backdrop tap: a press on the overlay itself (not bubbled from the panel).
  root.addEventListener('pointerdown', (e) => {
    if (e.target === root) close();
  });

  window.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      close();
      return;
    }
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;

    const line = e.key === 'ArrowDown' || e.key === 'ArrowUp';
    if (!line && e.key !== 'PageDown' && e.key !== 'PageUp') return;

    const target = e.target;
    const focusedOverlay = target instanceof Element ? target.closest('[class$="-overlay"]') : null;
    if (focusedOverlay && focusedOverlay !== root) return;

    const list = panel.querySelector<HTMLElement>('[class$="-scroll"]');
    if (!list || (target instanceof Node && list.contains(target))) return;

    const direction = e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 1;
    const step = line ? PANEL_SCROLL.lineStep : PANEL_SCROLL.pageFrac * list.clientHeight;
    list.scrollTop += direction * step;
    e.preventDefault();
  });
}

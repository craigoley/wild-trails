/**
 * Start-up notice — when the scene cannot start (no WebGL context), say why on
 * the page instead of leaving a dead, empty one. Imports nothing from three.
 */

export const STARTUP_NOTICE_TEXT =
  'Wild Trails needs WebGL to draw. Turn on hardware acceleration in your browser settings, or open the game in another browser.';

/**
 * Returns start(). If start throws, empties parent, adds one role="alert"
 * element carrying the message, and rethrows the SAME error so the console
 * still shows the cause.
 */
export function orStartupNotice<T>(parent: HTMLElement, start: () => T): T {
  try {
    return start();
  } catch (err) {
    parent.replaceChildren();
    const notice = document.createElement('div');
    notice.setAttribute('role', 'alert');
    notice.className = 'startup-notice';
    notice.textContent = STARTUP_NOTICE_TEXT;
    notice.style.cssText =
      'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;' +
      'box-sizing:border-box;padding:24px;text-align:center;font:18px/1.5 system-ui,sans-serif;' +
      'color:#f4f1e8;background:#1b1f24;';
    parent.appendChild(notice);
    throw err;
  }
}

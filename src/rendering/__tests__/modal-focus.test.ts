// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ModalFocus } from '../modalClass';
import { JournalPanel } from '../JournalPanel';

/** A HUD button plus a real JournalPanel, so the ✕ comes from addOverlayDismiss. */
function setup() {
  document.body.innerHTML = '';
  document.body.className = '';
  const hud = document.createElement('button');
  hud.textContent = 'Journal';
  document.body.appendChild(hud);
  const panel = new JournalPanel(document.body);
  return { hud, panel, focus: new ModalFocus() };
}

describe('ModalFocus', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('WILDTRAILS-T11 an open panel takes the focus', () => {
    const { hud, panel, focus } = setup();
    hud.focus();
    panel.setOpen(true);
    focus.sync(true);
    expect(document.activeElement).toBe(document.querySelector('.journal-overlay .overlay-close'));
  });

  it('WILDTRAILS-T11 a closed panel gives the focus back', () => {
    const { hud, panel, focus } = setup();
    hud.focus();
    panel.setOpen(true);
    focus.sync(true);
    panel.setOpen(false);
    focus.sync(false);
    expect(document.activeElement).toBe(hud);
  });

  it('WILDTRAILS-T11 closing focuses nothing when nothing had the focus', () => {
    const { panel, focus } = setup();
    panel.setOpen(true);
    focus.sync(true);
    panel.setOpen(false);
    focus.sync(false);
    expect(document.activeElement === document.body || document.activeElement === null).toBe(true);
  });
});

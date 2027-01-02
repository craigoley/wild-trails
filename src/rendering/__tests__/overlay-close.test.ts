// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createJournal } from '../../state/Journal';
import { BaitPanel } from '../BaitPanel';
import { JournalPanel } from '../JournalPanel';
import { MissionPanel } from '../MissionPanel';
import { ResearchPanel } from '../ResearchPanel';
import { ShopPanel } from '../ShopPanel';
import { WinScreen } from '../WinScreen';

/**
 * The soft-trap fix: both overlays must be dismissable by ✕, a backdrop tap, and
 * Escape (touch + keyboard parity), and the open/close toggle must round-trip.
 * Run under jsdom so the DOM close handlers are EXERCISED, not faked.
 */

const fireDown = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
const fireKey = (key: string, options: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};

beforeEach(() => {
  fireKey('Escape'); // Close panels whose window listeners outlive their test DOM.
  document.body.innerHTML = '';
});

describe('Journal overlay — dismissable', () => {
  it('the ✕ button closes it', () => {
    const p = new JournalPanel(document.body);
    p.setOpen(true);
    expect(p.isOpen()).toBe(true);
    fireDown(document.querySelector('.journal-overlay .overlay-close')!);
    expect(p.isOpen()).toBe(false);
  });

  it('a backdrop tap (press on the overlay, outside the panel) closes it', () => {
    const p = new JournalPanel(document.body);
    p.setOpen(true);
    fireDown(document.querySelector('.journal-overlay')!); // target === overlay root
    expect(p.isOpen()).toBe(false);
  });

  it('a press INSIDE the panel does NOT close it (only the backdrop does)', () => {
    const p = new JournalPanel(document.body);
    p.setOpen(true);
    fireDown(document.querySelector('.journal-panel')!); // inside the panel
    expect(p.isOpen()).toBe(true);
  });

  it('Escape closes it; other keys do not', () => {
    const p = new JournalPanel(document.body);
    p.setOpen(true);
    fireKey('a');
    expect(p.isOpen()).toBe(true);
    fireKey('Escape');
    expect(p.isOpen()).toBe(false);
  });

  it('the toggle round-trips: open then toggle returns to closed (hyp-a regression guard)', () => {
    const p = new JournalPanel(document.body);
    p.setOpen(true);
    expect(p.isOpen()).toBe(true);
    p.setOpen(!p.isOpen()); // the J / 📓 toggle (as main does)
    expect(p.isOpen()).toBe(false);
  });
});

describe('Mission overlay — dismissable (the identical sibling bug)', () => {
  it('✕, backdrop tap, and Escape each close it', () => {
    const p = new MissionPanel(document.body);

    p.setOpen(true);
    fireDown(document.querySelector('.mission-overlay .overlay-close')!);
    expect(p.isOpen()).toBe(false);

    p.setOpen(true);
    fireDown(document.querySelector('.mission-overlay')!);
    expect(p.isOpen()).toBe(false);

    p.setOpen(true);
    fireKey('Escape');
    expect(p.isOpen()).toBe(false);
  });
});

describe('Close by keyboard and screen reader', () => {
  it('WILDTRAILS-T2 the close button answers a click with no pointer press', () => {
    const p = new JournalPanel(document.body);
    p.setOpen(true);
    document.querySelector<HTMLButtonElement>('.journal-overlay .overlay-close')!.click();
    expect(p.isOpen()).toBe(false);
  });
});

describe('Scroll by keyboard', () => {
  it('WILDTRAILS-T60 the arrow keys scroll every panel with a list', () => {
    const noop = () => {};
    const panels = {
      journal: new JournalPanel(document.body),
      mission: new MissionPanel(document.body),
      research: new ResearchPanel(document.body, noop, noop),
      shop: new ShopPanel(document.body, noop, noop),
      bait: new BaitPanel(document.body, noop),
    };
    for (const [name, panel] of Object.entries(panels)) {
      panel.setOpen(true);
      const close = document.querySelector<HTMLButtonElement>(`.${name}-overlay .overlay-close`)!;
      const list = document.querySelector<HTMLElement>(`.${name}-scroll`)!;
      close.focus();

      expect(fireKey('ArrowDown').defaultPrevented, name).toBe(true);
      expect(list.scrollTop, name).toBe(60);
      expect(fireKey('ArrowUp').defaultPrevented, name).toBe(true);
      expect(list.scrollTop, name).toBe(0);
      expect(document.activeElement, name).toBe(close);
      panel.setOpen(false);
    }
  });

  it('WILDTRAILS-T60 the page keys scroll by a page', () => {
    new JournalPanel(document.body).setOpen(true);
    const list = document.querySelector<HTMLElement>('.journal-scroll')!;
    Object.defineProperty(list, 'clientHeight', { value: 200 });
    document.querySelector<HTMLButtonElement>('.overlay-close')!.focus();

    expect(fireKey('PageDown').defaultPrevented).toBe(true);
    expect(list.scrollTop).toBe(180);
    expect(fireKey('PageDown', { repeat: true }).defaultPrevented).toBe(true);
    expect(list.scrollTop).toBe(360);
    expect(fireKey('PageUp').defaultPrevented).toBe(true);
    expect(list.scrollTop).toBe(180);
    expect(fireKey('PageUp', { repeat: true }).defaultPrevented).toBe(true);
    expect(list.scrollTop).toBe(0);
  });

  it('WILDTRAILS-T60 the browser scrolls when the focus is in the list', () => {
    new MissionPanel(document.body).setOpen(true);
    const panel = new JournalPanel(document.body);
    panel.refresh(createJournal());
    panel.setOpen(true);
    const list = document.querySelector<HTMLElement>('.journal-scroll')!;
    const button = list.querySelector('button')!;
    button.focus();
    expect(document.activeElement).toBe(button);

    expect(fireKey('ArrowDown').defaultPrevented).toBe(false);
    expect(list.scrollTop).toBe(0);
    expect(document.querySelector('.mission-scroll')!.scrollTop).toBe(0);
  });

  it('WILDTRAILS-T60 a closed panel leaves the arrow keys alone', () => {
    const panel = new JournalPanel(document.body);
    panel.setOpen(true);
    panel.setOpen(false);
    const list = document.querySelector<HTMLElement>('.journal-scroll')!;

    expect(fireKey('ArrowDown').defaultPrevented).toBe(false);
    expect(list.scrollTop).toBe(0);
  });

  it('leaves modified and already cancelled keys alone', () => {
    new JournalPanel(document.body).setOpen(true);
    const list = document.querySelector<HTMLElement>('.journal-scroll')!;
    const close = document.querySelector<HTMLButtonElement>('.overlay-close')!;
    close.focus();

    for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
      expect(fireKey('ArrowDown', { [modifier]: true }).defaultPrevented, modifier).toBe(false);
      expect(list.scrollTop, modifier).toBe(0);
    }
    close.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    expect(fireKey('ArrowDown').defaultPrevented).toBe(true);
    expect(list.scrollTop).toBe(0);
  });

  it('leaves arrow keys alone when the open panel has no list', () => {
    new WinScreen(document.body).show();
    document.querySelector<HTMLButtonElement>('.overlay-close')!.focus();
    expect(fireKey('ArrowDown').defaultPrevented).toBe(false);
  });
});

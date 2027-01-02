// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onPress } from '../../utils/press';
import { Controls } from '../Controls';

/** What a browser sends for one tap: the click comes last and may land on another element. */
const tap = (el: Element, clicked: Element = el) => {
  el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  el.dispatchEvent(new Event('pointerup', { bubbles: true }));
  clicked.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
};

const button = (run: () => void): HTMLButtonElement => {
  const el = document.createElement('button');
  document.body.appendChild(el);
  onPress(el, run);
  return el;
};

/** Each Controls listens on the window for good; take its listeners off after a test so an earlier one cannot answer a later key. */
const windowListeners: Array<[string, EventListenerOrEventListenerObject]> = [];
const addWindowListener = window.addEventListener.bind(window);

beforeEach(() => {
  document.body.innerHTML = '';
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    windowListeners.push([type, listener as EventListenerOrEventListenerObject]);
    addWindowListener(type, listener, options);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const [type, listener] of windowListeners.splice(0)) window.removeEventListener(type, listener);
});

describe('onPress', () => {
  it('WILDTRAILS-T2 a click from a key or a screen reader runs the action', () => {
    const run = vi.fn();
    button(run).click();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('WILDTRAILS-T2 a tap runs the action once', () => {
    const run = vi.fn();
    tap(button(run));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('a tap that closes a panel does not press the button behind it', () => {
    const behind = vi.fn();
    tap(button(() => {}), button(behind));
    expect(behind).not.toHaveBeenCalled();
  });

  it('a key press right after a tap still counts', () => {
    const run = vi.fn();
    const el = button(run);
    tap(el);
    el.click();
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe('Keys and buttons together', () => {
  it('WILDTRAILS-T2 Space catches unless a button has the focus', () => {
    const intent = new Controls(document.body).intent;
    const key = (target: EventTarget, type: string) =>
      target.dispatchEvent(new KeyboardEvent(type, { key: ' ', bubbles: true, cancelable: true }));
    key(document.querySelector('.action-journal, .action-btn')!, 'keydown');
    key(window, 'keyup');
    expect(intent.catchPressed).toBe(false);
    key(window, 'keydown');
    expect(intent.catchPressed).toBe(true);
  });

  it('WILDTRAILS-T56 the player stops when the window loses the focus', () => {
    const controls = new Controls(document.body);
    const key = (type: string, name = 'd') =>
      window.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }));
    key('keydown');
    expect(controls.intent.moveX).toBe(1);
    window.dispatchEvent(new Event('blur'));
    expect(controls.intent.moveX).toBe(0);
    expect(controls.intent.moveY).toBe(0);
    key('keydown');
    expect(controls.intent.moveX).toBe(1);
  });

  it('WILDTRAILS-T56 a browser shortcut is not a game key', () => {
    const controls = new Controls(document.body);
    for (const [key, modifier] of [['f', 'ctrlKey'], ['r', 'ctrlKey'], ['d', 'metaKey']] as const) {
      const event = new KeyboardEvent('keydown', { key, [modifier]: true, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(controls.intent.catchPressed).toBe(false);
    expect(controls.intent.researchToggle).toBe(false);
    expect(controls.intent.moveX).toBe(0);
    expect(controls.intent.moveY).toBe(0);
  });

  it('WILDTRAILS-T56 releasing Command lets go of every key', () => {
    const controls = new Controls(document.body);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
    expect(controls.intent.moveX).toBe(1);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Meta' }));
    expect(controls.intent.moveX).toBe(0);
  });

  it('WILDTRAILS-T56 a held key walks and Shift sneaks', () => {
    const controls = new Controls(document.body);
    const key = (type: string, name: string) => window.dispatchEvent(new KeyboardEvent(type, { key: name }));
    key('keydown', 'd');
    expect(controls.intent.moveX).toBe(1);
    key('keydown', 'Shift');
    expect(controls.intent.moveX).toBeCloseTo(0.42);
    key('keyup', 'Shift');
    expect(controls.intent.moveX).toBe(1);
    key('keyup', 'd');
    expect(controls.intent.moveX).toBe(0);
  });

  it('WILDTRAILS-T56 a finger on the stick keeps walking after a blur', () => {
    const controls = new Controls(document.body);
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    const touchEvent = (type: string, x: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'changedTouches', {
        value: [{ identifier: 1, clientX: x, clientY: 0 }],
      });
      return event;
    };
    canvas.dispatchEvent(touchEvent('touchstart', 0));
    document.body.dispatchEvent(touchEvent('touchmove', 80));
    expect(controls.intent.moveX).toBeGreaterThan(0);
    const beforeBlur = controls.intent.moveX;
    window.dispatchEvent(new Event('blur'));
    expect(controls.intent.moveX).toBe(beforeBlur);
  });

  describe('a panel is open', () => {
    const key = (type: string, name: string) => {
      const event = new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      return event;
    };

    it('WILDTRAILS-T59 a key does not walk the player behind a panel', () => {
      const controls = new Controls(document.body);
      key('keydown', 'd');
      expect(controls.intent.moveX).toBe(1);
      controls.setPanelOpen(true);
      expect(controls.intent.moveX).toBe(0);
      expect(controls.intent.moveY).toBe(0);
      key('keydown', 'ArrowDown');
      expect(controls.intent.moveX).toBe(0);
      expect(controls.intent.moveY).toBe(0);
    });

    it('WILDTRAILS-T59 a key starts nothing behind a panel', () => {
      const controls = new Controls(document.body);
      controls.setPanelOpen(true);
      const space = key('keydown', ' ');
      for (const name of ['f', 'b', 'h']) key('keydown', name);
      expect(controls.intent.catchPressed).toBe(false);
      expect(controls.intent.baitDeploy).toBe(false);
      expect(controls.intent.hideDeploy).toBe(false);
      expect(space.defaultPrevented).toBe(false);
    });

    it('WILDTRAILS-T59 a held key walks again when the panel closes', () => {
      const controls = new Controls(document.body);
      controls.setPanelOpen(true);
      key('keydown', 'd');
      key('keydown', 'w');
      key('keyup', 'w');
      controls.setPanelOpen(false);
      expect(controls.intent.moveX).toBe(1);
      expect(controls.intent.moveY).toBe(0);
    });

    it('WILDTRAILS-T59 the stick rests while a panel is open', () => {
      const controls = new Controls(document.body);
      const canvas = document.createElement('canvas');
      document.body.append(canvas);
      const touchEvent = (type: string, x: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'changedTouches', {
          value: [{ identifier: 1, clientX: x, clientY: 0 }],
        });
        return event;
      };
      canvas.dispatchEvent(touchEvent('touchstart', 0));
      document.body.dispatchEvent(touchEvent('touchmove', 80));
      expect(controls.intent.moveX).toBeGreaterThan(0);
      controls.setPanelOpen(true);
      expect(controls.intent.moveX).toBe(0);
      document.body.dispatchEvent(touchEvent('touchmove', 90));
      expect(controls.intent.moveX).toBe(0);
      controls.setPanelOpen(false);
      document.body.dispatchEvent(touchEvent('touchmove', 90));
      expect(controls.intent.moveX).toBeGreaterThan(0);
    });

    it('WILDTRAILS-T59 the panel keys work while a panel is open', () => {
      const controls = new Controls(document.body);
      controls.setPanelOpen(true);
      for (const name of ['j', 'm', 'r', 'e', 'k', '2']) key('keydown', name);
      expect(controls.intent.journalToggle).toBe(true);
      expect(controls.intent.missionToggle).toBe(true);
      expect(controls.intent.researchToggle).toBe(true);
      expect(controls.intent.baitPanelToggle).toBe(true);
      expect(controls.intent.muteToggle).toBe(true);
      expect(controls.intent.baitSelect).toBe(1);
    });

    it('WILDTRAILS-T59 the play keys work with no panel open', () => {
      const controls = new Controls(document.body);
      key('keydown', 'd');
      expect(controls.intent.moveX).toBe(1);
      const space = key('keydown', ' ');
      key('keydown', 'b');
      key('keydown', 'h');
      expect(controls.intent.catchPressed).toBe(true);
      expect(space.defaultPrevented).toBe(true);
      expect(controls.intent.baitDeploy).toBe(true);
      expect(controls.intent.hideDeploy).toBe(true);
    });
  });
});

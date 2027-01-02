// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

beforeEach(() => {
  document.body.innerHTML = '';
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
});

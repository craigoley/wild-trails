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
});

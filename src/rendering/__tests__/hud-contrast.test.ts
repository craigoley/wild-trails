import { describe, expect, it } from 'vitest';
import css from '../../style.css?raw';

/**
 * Text on the play screen lies over the game world, and the winter meadow is pale. Each rule must bring its own backing:
 * this lays the backing over that ground, lays the text over both, and computes the WCAG contrast.
 */
const WINTER_MEADOW: Rgb = [177, 192, 207]; // the palest winter ground (the coast), read from the rendered game

type Rgb = [number, number, number];

/** One declaration of the FIRST rule with exactly this selector, with a var() replaced by its :root value. */
function declared(selector: string, property: string): string | undefined {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`no rule for ${selector}`);
  const body = css.slice(start, css.indexOf('\n}', start));
  const value = body.match(new RegExp(`\\n  ${property}: ([^;]+);`))?.[1];
  const name = value?.match(/^var\((--[a-z-]+)\)$/)?.[1];
  return name ? css.match(new RegExp(`\\n  ${name}: ([^;]+);`))?.[1] : value;
}

/** Lay a CSS colour (#rrggbb or rgba()) over an opaque one. */
function over(colour: string, under: Rgb): Rgb {
  const hex = colour.match(/^#([0-9a-f]{6})$/i)?.[1];
  const [r, g, b, a = 1] = hex
    ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
    : (colour.match(/^rgba?\(([^)]+)\)$/)?.[1] ?? '').split(',').map(Number);
  if (![r, g, b, a].every(Number.isFinite)) throw new Error(`cannot read the colour ${colour}`);
  return [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a)];
}

function luminance(colour: Rgb): number {
  const [r, g, b] = colour.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of `text`'s colour on `box`'s backing, over the winter meadow. A rule with no backing shows the bare ground. */
function contrast(text: string, box = text): number {
  const ground = over(declared(box, 'background') ?? 'rgba(0, 0, 0, 0)', WINTER_MEADOW);
  const [low, high] = [luminance(ground), luminance(over(declared(text, 'color')!, ground))].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

describe('play screen text over the winter meadow', () => {
  it.each([
    ['.hud-biome'], ['.hud-status'], ['.hud-credits'], ['.hud-hidden'], ['.hud-bait-notice'], ['.bait-hint'], ['.action-btn'],
    ['.touch-hint'], ['.hud-target-name', '.hud-target'], ['.hud-target-count', '.hud-target'],
  ])('WILDTRAILS-T8 play screen text reaches 4.5 on the winter meadow: %s', (text, box?: string) => {
    expect(contrast(text, box ?? text)).toBeGreaterThanOrEqual(4.5);
  });

  it('WILDTRAILS-T16 a hint banner on a wide screen clears the left HUD column', () => {
    const clear = Number(css.match(/\n {2}--hud-left-clear: (\d+)px;/)?.[1]);
    expect(clear).toBeGreaterThan(0);
    const rule = css.match(/@media \(min-width: 601px\) \{\s*\.hud-banner \{([^}]*)\}/)?.[1];
    expect(rule, 'a wide-screen .hud-banner rule').toBeDefined();
    expect(rule).toMatch(/max-width: calc\(100vw - 2 \* var\(--hud-left-clear\)\);/);
    for (const screen of [601, 960, 1920]) {
      const widest = screen - 2 * clear; // the banner at its widest, as the rule computes it
      const left = (screen - widest) / 2; // left: 50% with translateX(-50%) centres it
      expect(left, `${screen}px wide`).toBeGreaterThanOrEqual(clear);
      expect(widest, `${screen}px wide`).toBeGreaterThan(0);
    }
  });

  it('WILDTRAILS-T8 a disabled button reaches 3 on the winter meadow', () => {
    expect(declared('.action-btn.disabled', 'opacity')).toBeUndefined();
    const ground = '.action-btn'; // the disabled rule keeps the button's own backing
    expect(declared('.action-btn.disabled', 'background')).toBeUndefined();
    expect(contrast('.action-btn.disabled', ground)).toBeGreaterThanOrEqual(3);
  });
});

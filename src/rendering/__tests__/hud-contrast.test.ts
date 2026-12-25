import { describe, expect, it } from 'vitest';
import css from '../../style.css?raw';
import { targetForMission } from '../../game/catchTarget';
import { createJournal } from '../../state/Journal';
import { MISSIONS, SPECIES } from '../../utils/constants';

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

/** The value of a :root custom property, as written. */
function rootValue(name: string): string {
  const value = css.match(new RegExp(`\\n {2}${name}: ([^;]+);`))?.[1];
  if (value === undefined) throw new Error(`no :root value for ${name}`);
  return value;
}

/** A CSS length (px, vw, a plain number, var() or calc() of those) in px, on a screen `screen` px wide. */
function length(value: string, screen: number): number {
  const v = value.trim();
  const number = v.match(/^(-?\d+(?:\.\d+)?)(px|vw)?$/);
  if (number) return Number(number[1]) * (number[2] === 'vw' ? screen / 100 : 1);
  const name = v.match(/^var\((--[a-z-]+)\)$/)?.[1];
  if (name) return length(rootValue(name), screen);
  const inner = v.match(/^calc\((.*)\)$/)?.[1];
  if (inner === undefined) throw new Error(`cannot read the length ${value}`);
  const tokens = inner.match(/var\(--[a-z-]+\)|calc\((?:[^()]|\([^()]*\))*\)|-?\d+(?:\.\d+)?(?:px|vw)?|[+*-]/g) ?? [];
  if (tokens.join('') !== inner.replace(/\s+/g, '')) throw new Error(`cannot read the length ${value}`);
  let at = 0;
  const product = (): number => {
    let result = length(tokens[at++], screen);
    while (tokens[at] === '*') {
      at++;
      result *= length(tokens[at++], screen);
    }
    return result;
  };
  let sum = product();
  while (tokens[at] === '+' || tokens[at] === '-') sum += (tokens[at++] === '+' ? 1 : -1) * product();
  if (at !== tokens.length) throw new Error(`cannot read the length ${value}`);
  return sum;
}

/** One declaration for `selector` inside the wide-screen `@media (min-width: 601px)` blocks; the last one wins. */
function wideDeclared(selector: string, property: string): string | undefined {
  let found: string | undefined;
  const open = /@media \(min-width: 601px\) \{/g;
  for (let media = open.exec(css); media; media = open.exec(css)) {
    const start = media.index + media[0].length;
    let at = start;
    for (let depth = 1; depth > 0 && at < css.length; at++) depth += css[at] === '{' ? 1 : css[at] === '}' ? -1 : 0;
    const block = css.slice(start, at - 1).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selectors, body] of block.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!selectors.split(',').map((s) => s.trim()).includes(selector)) continue;
      found = body.match(new RegExp(`(?:^|[;\\s])${property}: ([^;]+);`))?.[1] ?? found;
    }
  }
  return found;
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
    const clear = length(rootValue('--hud-left-clear'), 0); // built from the column's geometry; no vw in it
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

  it('WILDTRAILS-T16 a hint banner on a wide screen clears the left HUD column: the Rock Ptarmigan chip, 640x900, 150% text', () => {
    // The review's case, built from what the game shows (main.ts: targetChip.update for the tracked mission, and the
    // research hint Missions.ts raises when a ptarmigan is caught without greens bait). Text-only zoom scales every font
    // size and no px or vw length.
    const [screen, high, zoom] = [640, 900, 1.5];
    const mission = 'research-ptarmigan-greens'; // "Research: The High Grazer"
    const target = targetForMission(mission, createJournal());
    expect(target?.species).toBe('ptarmigan');
    const name = SPECIES[target!.species].displayName;
    expect(name).toBe('Rock Ptarmigan');
    const hint = MISSIONS[mission].hint!;
    expect(hint.length).toBeGreaterThan(0);
    const px = (value: string): number => length(value.trim().split(/\s+/)[0], screen);
    const fontPx = (selector: string): number => px(declared(selector, 'font-size')!) * zoom;
    // A lower bound on a line's width: half an em per character, which any of the HUD's bold faces exceeds.
    const textWidth = (text: string, font: number): number => text.length * font * 0.5;
    const picked = (selector: string, property: string): string | undefined =>
      wideDeclared(selector, property) ?? declared(selector, property); // the wide rule comes later and wins
    expect(screen).toBeGreaterThanOrEqual(601); // so the wide-screen rules apply

    // The chip: border, padding, the 30px thumb, the gap and the name, held only by its max-width.
    const [padTop, padRight = padTop, , padLeft = padRight] = declared('.hud-target', 'padding')!.split(/\s+/).map(px);
    const border = px(declared('.hud-target', 'border')!);
    const thumb = px(declared('.hud-target .species-thumb', 'width')!);
    const gap = px(declared('.hud-target', 'gap')!);
    const natural = 2 * border + padLeft + thumb + gap + textWidth(name, fontPx('.hud-target-name')) + padRight;
    const cap = picked('.hud-target', 'max-width');
    expect(cap, 'the chip has a max-width').toBeDefined();
    const chipWidth = Math.min(natural, length(cap!, screen));
    // The box holds the name only if the name is cut off at the box, rather than drawn past it.
    expect(picked('.hud-target-text', 'min-width')).toBe('0');
    expect(picked('.hud-target-name', 'overflow')).toBe('hidden');
    const pulse = Number(css.match(/@keyframes hud-target-pulse[\s\S]*?scale\((1\.\d+)\)/)?.[1]); // .is-near, when near
    expect(pulse, 'the near-pulse scale').toBeGreaterThan(1);
    const chipLeft = length(declared('.hud-target', 'left')!, screen);
    const chipRight = chipLeft + chipWidth + (chipWidth * (pulse - 1)) / 2; // scale() grows it about its centre

    // The banner: a long hint fills its max-width and is centred (left: 50% with translateX(-50%)).
    const [bannerPadY, bannerPadX = bannerPadY] = declared('.hud-banner', 'padding')!.split(/\s+/).map(px);
    const hintFont = fontPx('.banner-hint');
    const bannerMax = length(picked('.hud-banner', 'max-width')!, screen);
    const bannerWidth = Math.min(textWidth(hint, hintFont) + 2 * bannerPadX, bannerMax);
    const bannerLeft = (screen - bannerWidth) / 2;

    // 18% of 900px puts the banner across the chip's row, so only the horizontal clearance keeps them apart.
    const bannerTop = (Number(declared('.hud-banner', 'top')!.match(/^(\d+)%$/)![1]) * high) / 100;
    const chipTop = length(declared('.hud-target', 'top')!, screen);
    expect(bannerTop + 2 * bannerPadY + hintFont).toBeGreaterThan(chipTop);
    expect(bannerTop).toBeLessThan(chipTop + length(declared('.hud-target', 'min-height')!, screen));

    expect(bannerLeft, 'the hint banner starts right of the Rock Ptarmigan chip').toBeGreaterThanOrEqual(chipRight);

    // The class around that probe: any wide screen and any text zoom. The chip is taken at its rendered width (its
    // natural width, held by the cap that screen applies) and the banner at its widest, so neither side is guessed.
    for (const width of [601, 640, 800, 960, 1280, 1920]) {
      const bannerEdge = (width - length(picked('.hud-banner', 'max-width')!, width)) / 2;
      for (const textZoom of [1, 1.5, 2, 3]) {
        const font = px(declared('.hud-target-name', 'font-size')!) * textZoom;
        const full = 2 * border + padLeft + thumb + gap + textWidth(name, font) + padRight;
        const rendered = Math.min(full, length(picked('.hud-target', 'max-width')!, width));
        const right = chipLeft + rendered + (rendered * (pulse - 1)) / 2;
        expect(bannerEdge, `${width}px wide at ${textZoom * 100}% text`).toBeGreaterThanOrEqual(right);
      }
      // The rest of the column widens with its text too, so each box is held only by its cap (none: Infinity), and
      // holds its text only if the text is cut off there rather than drawn past the edge.
      for (const [box, clips] of [
        ['.hud-time', '.time-label'],
        ['.hud-biome', '.hud-biome'],
        ['.hud-status', '.hud-status'],
        ['.hud-credits', '.hud-credits'],
      ] as const) {
        const boxCap = picked(box, 'max-width');
        const boxWidth = boxCap === undefined ? Infinity : length(boxCap, width);
        const boxRight = length(declared(box, 'left')!, width) + boxWidth;
        expect(boxRight, `${box} right edge on a ${width}px screen`).toBeLessThanOrEqual(bannerEdge);
        expect(picked(clips, 'overflow'), `${clips} cuts off its text`).toBe('hidden');
      }
    }
  });

  it('WILDTRAILS-T8 a disabled button reaches 3 on the winter meadow', () => {
    expect(declared('.action-btn.disabled', 'opacity')).toBeUndefined();
    const ground = '.action-btn'; // the disabled rule keeps the button's own backing
    expect(declared('.action-btn.disabled', 'background')).toBeUndefined();
    expect(contrast('.action-btn.disabled', ground)).toBeGreaterThanOrEqual(3);
  });
});

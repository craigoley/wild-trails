import { describe, expect, it } from 'vitest';
import css from '../../style.css?raw';

const sheet = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** The text of every `@media (prefers-reduced-motion: reduce) { ... }` block, found by matching braces. */
function reducedMotionBlocks(): string[] {
  const blocks: string[] = [];
  const head = /@media \(prefers-reduced-motion: reduce\)\s*\{/g;
  for (let m = head.exec(sheet); m; m = head.exec(sheet)) {
    let depth = 1;
    let i = head.lastIndex;
    while (depth > 0 && i < sheet.length) {
      if (sheet[i] === '{') depth += 1;
      else if (sheet[i] === '}') depth -= 1;
      i++;
    }
    blocks.push(sheet.slice(head.lastIndex, i - 1));
  }
  return blocks;
}

/** Each flat rule as selector list -> `animation` value (undefined when it has none). */
function rules(text: string): { selectors: string[]; animation?: string }[] {
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()),
    animation: m[2].match(/(?:^|[;\s])animation:\s*([^;]+);/)?.[1].trim(),
  }));
}

const stilled = new Set(
  reducedMotionBlocks().flatMap((b) => rules(b).filter((r) => r.animation === 'none').flatMap((r) => r.selectors)),
);

/** Moving selectors outside the reduced-motion blocks. */
const moving = rules(reducedMotionBlocks().reduce((t, b) => t.replace(b, ''), sheet))
  .filter((r) => r.animation && r.animation !== 'none')
  .flatMap((r) => r.selectors);

/** Its animation is what fades it out and nothing else hides it, so it must keep running. */
const KEEPS_ANIMATION = ['.touch-hint'];

describe('less motion', () => {
  it('WILDTRAILS-T13 each animation has a still version', () => {
    expect(moving).toContain('.bait-hint');
    expect(moving).toContain('.action-bait.pulse');
    const missing = moving.filter((s) => !KEEPS_ANIMATION.includes(s) && !stilled.has(s));
    expect(missing).toEqual([]);
  });

  it('WILDTRAILS-T13 the touch hint still fades out', () => {
    expect(moving).toContain('.touch-hint');
    expect(stilled.has('.touch-hint')).toBe(false);
  });
});

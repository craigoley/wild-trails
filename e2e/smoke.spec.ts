import { test, expect } from '@playwright/test';
import { findCardHtml } from '../src/rendering/FindCard';
import { SPECIES_ORDER } from '../src/utils/constants';

/**
 * L2 smoke (every-PR, no baselines, platform-independent). Catches hard render breakage +
 * boot JS errors WITHOUT a cross-platform screenshot baseline:
 *  - the page loads and the canvas mounts,
 *  - the render loop runs (window.__renderReady fires) and the canvas isn't blank,
 *  - NO console errors on boot,
 *  - the key HUD DOM elements are present (which Playwright CAN see — unlike anything
 *    in-canvas; see the README's "canvas wall").
 */
test('boot: canvas renders, no console errors, HUD present', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?seed=1'); // a pinned seed -> deterministic boot (sim still runs)

  // The render loop reached its first rendered frame.
  await page.waitForFunction(() => (window as { __renderReady?: boolean }).__renderReady === true, null, {
    timeout: 30_000,
  });

  // The canvas mounted with real dimensions.
  const canvas = page.locator('#app canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(100);
  expect(box!.height).toBeGreaterThan(100);

  // Not blank: a rendered WebGL scene screenshots to a non-trivial PNG (a blank/uniform
  // canvas compresses to a few hundred bytes; the grid + ground + props are far bigger).
  const shot = await canvas.screenshot();
  expect(shot.length).toBeGreaterThan(5_000);

  // The HUD DOM is PRESENT (the regression L2 guards: an element vanished). Attached,
  // not strict-visible — the CATCH button boots dimmed/disabled + the canvas overlays
  // them, which is fine; what we pin is that they exist in the DOM.
  for (const sel of ['.action-catch', '.action-bait', '.action-hide', '.action-journal', '.action-missions']) {
    await expect(page.locator(sel)).toBeAttached();
  }

  // No console errors / uncaught exceptions on boot — the regression a Vite/render bump can slip past.
  expect(errors).toEqual([]);
});

/** The longest fact of all animals has to fit without hiding the player, the labels or a button. */
for (const [name, width, height] of [
  ['a phone', 390, 844],
  ['a phone held sideways', 844, 390],
  ['a small phone held sideways', 667, 375],
  ['a computer', 1280, 800],
] as const) {
  test(`the card for a new animal covers neither the player nor the controls on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/?seed=7&freeze=1');
    await page.waitForFunction(() => (window as { __renderReady?: boolean }).__renderReady === true, null, { timeout: 30_000 });
    const longest = SPECIES_ORDER.map((id) => findCardHtml(id, null, 60, 76)).sort((a, b) => b.length - a.length)[0];
    const { card, others } = await page.evaluate((html) => {
      const el = document.querySelector<HTMLElement>('.find-card')!;
      el.innerHTML = html;
      el.style.display = '';
      el.style.animation = 'none';
      const box = (e: Element) => {
        const { left, right, top, bottom } = e.getBoundingClientRect();
        return { what: e.className, left, right, top, bottom };
      };
      const others = [...document.querySelectorAll('.hud-target, .hud-biome, .hud-status, [class*="action-"]')].map(box);
      return { card: box(el), others: others.filter((o) => o.right > o.left) };
    }, longest);
    expect(others.length).toBeGreaterThan(5);
    // The camera keeps the player close to the middle of the screen.
    const player = { what: 'player', left: width / 2 - 15, right: width / 2 + 15, top: height / 2 - 15, bottom: height / 2 + 15 };
    const covered = [player, ...others].filter(
      (o) => o.left < card.right && o.right > card.left && o.top < card.bottom && o.bottom > card.top,
    );
    expect(covered.map((o) => o.what)).toEqual([]);
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(width);
    expect(card.top).toBeGreaterThanOrEqual(0);
    expect(card.bottom).toBeLessThanOrEqual(height);
  });
}

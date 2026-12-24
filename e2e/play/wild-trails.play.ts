import { expect, test, type Page } from '@playwright/test';
import { ISO_YAW, TOUCH } from '../../src/utils/constants';
import { PlayRecorder } from './recorder';

// Plays the way a first-time player does: starts, walks up to the nearest animal, tries to catch it, does that
// for a minute, looks into every panel and comes back after a reload. The canvas can't be read, so `?debug=1`
// tells the player what a person would see there: where they stand and which animals are about.

const PLAY_MS = 60_000;
const STEP_MS = 80;
/** From here on the phone player walks slowly, so as not to be noticed. */
const SNEAK_FROM = 9;
/** A light push on the stick: inside its inner ring, so the player sneaks. */
const SNEAK_PUSH = TOUCH.sneakEdge * 0.8;
/** A patient player holds still this long at most for the ring under the animal to fill. */
const RING_MS = 6000;
/** An animal that isn't caught after this long is left alone. */
const PATIENCE_MS = 12_000;

interface Seen {
  player: { x: number; y: number };
  biome: string;
  season: string;
  dayPhase: string;
  /** How full the ring under the animal in reach is, 0..1. */
  settled: number;
  animals: { species: string; x: number; y: number; aiState: string }[];
}
const look = (page: Page) => page.evaluate(() => (window as unknown as { __wildTrails: () => Seen }).__wildTrails());

/** Walks in a direction on the screen; a push of 0 stands still. */
type Walk = (x: number, y: number, push: number) => Promise<void>;

async function keys(page: Page): Promise<Walk> {
  const held = new Set<string>();
  return async (x, y, push) => {
    const wanted = new Set<string>();
    if (push > 0) {
      if (Math.abs(x) > 0.38) wanted.add(x < 0 ? 'ArrowLeft' : 'ArrowRight');
      if (Math.abs(y) > 0.38) wanted.add(y < 0 ? 'ArrowUp' : 'ArrowDown');
    }
    for (const key of [...held].filter((key) => !wanted.has(key))) {
      await page.keyboard.up(key);
      held.delete(key);
    }
    for (const key of [...wanted].filter((key) => !held.has(key))) {
      await page.keyboard.down(key);
      held.add(key);
    }
  };
}

async function thumb(page: Page): Promise<Walk> {
  const client = await page.context().newCDPSession(page);
  const size = page.viewportSize()!;
  const from = { x: Math.round(size.width * 0.35), y: Math.round(size.height * 0.62) };
  let down = false;
  return async (x, y, push) => {
    if (push === 0) {
      if (down) await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      down = false;
      return;
    }
    if (!down) await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    down = true;
    const at = { x: from.x + x * push * TOUCH.stickRange, y: from.y + y * push * TOUCH.stickRange };
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] });
  };
}

/** The way on the screen from the player to a place in the world: the reverse of the turn in game/Player.ts. */
function wayTo(seen: Seen, place: { x: number; y: number }) {
  const dx = place.x - seen.player.x;
  const dy = place.y - seen.player.y;
  const far = Math.hypot(dx, dy) || 1;
  const [cos, sin] = [Math.cos(ISO_YAW), Math.sin(ISO_YAW)];
  return { far, x: (dx * cos - dy * sin) / far, y: (dx * sin + dy * cos) / far };
}

/** The shop opens by itself when the player walks into it. Leaves any open panel by its own Close button. */
async function leavePanel(page: Page, recorder: PlayRecorder): Promise<boolean> {
  if (!(await page.evaluate(() => document.body.classList.contains('modal-open')))) return false;
  await page.waitForTimeout(500);
  await recorder.shot('a panel that opened on the way');
  recorder.saw('walked into a panel, and closed it');
  await page.getByRole('button', { name: 'Close', exact: true }).filter({ visible: true }).first().click();
  await page.waitForFunction(() => !document.body.classList.contains('modal-open'));
  return true;
}

const found = (page: Page) =>
  page.evaluate(() => {
    const journal = JSON.parse(localStorage.getItem('wild-trails:journal') ?? '{}') as { species?: Record<string, unknown> };
    return Object.keys(journal.species ?? {});
  });

const players = [
  {
    name: 'phone, touch, sneaks up',
    device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    hands: thumb,
    sneaks: true,
    press: (page: Page) => page.locator('.action-catch').tap({ timeout: 3000 }),
  },
  {
    // A small window, because the scene is drawn in software here and a large one leaves few frames to play by
    name: 'computer, keyboard, runs up',
    device: { viewport: { width: 960, height: 600 } },
    hands: keys,
    sneaks: false,
    press: (page: Page) => page.keyboard.press('Space'),
  },
];

for (const player of players) {
  test.describe(player.name, () => {
    test.use(player.device);

    test('walks up to animals and tries to catch them', async ({ page }) => {
      const recorder = await PlayRecorder.start(page, player.name);
      const facts: Record<string, string | number | boolean> = {};
      let outcome = 'could not start';
      let finished = false;
      try {
        await page.goto('/?debug=1');
        await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
        // The debug panel lies over the game, and a player doesn't have it
        await page.addStyleTag({ content: '.hud-debug, .mission-debug { display: none !important }' });
        await page.waitForTimeout(1000);
        await recorder.shot('the start screen');
        await page.locator('.start-primary').click();
        await page.locator('.start-overlay').waitFor({ state: 'hidden' });
        await page.waitForTimeout(1500);
        await recorder.shot('the first look at the world');
        outcome = 'started and did not get to the end';

        const start = await look(page);
        facts['season'] = start.season;
        facts['animals in sight at the start'] = start.animals.length;
        const walk = await player.hands(page);
        const catchButton = page.locator('.action-catch');
        const until = Date.now() + PLAY_MS;
        let target = '';
        let targetSince = 0;
        let tries = 0;
        let fullRings = 0;
        while (Date.now() < until) {
          if (await leavePanel(page, recorder)) {
            targetSince = 0;
            continue;
          }
          const seen = await look(page);
          const near = seen.animals.map((animal) => ({ animal, way: wayTo(seen, animal) })).sort((a, b) => a.way.far - b.way.far);
          const next = near.find(({ animal }) => animal.species !== target || Date.now() - targetSince < PATIENCE_MS) ?? near[0];
          if (!next) {
            await walk(0, 0, 0);
            await page.waitForTimeout(500);
            continue;
          }
          if (next.animal.species !== target) {
            target = next.animal.species;
            targetSince = Date.now();
          }
          if (await catchButton.evaluate((button) => !button.classList.contains('disabled'))) {
            await walk(0, 0, 0);
            if (player.sneaks) {
              const from = Date.now();
              const ready = () => catchButton.evaluate((button) => !button.classList.contains('disabled'));
              while (Date.now() - from < RING_MS && (await look(page)).settled < 1 && (await ready())) await page.waitForTimeout(STEP_MS);
              if (!(await ready())) continue; // it walked off
              if ((await look(page)).settled === 1) fullRings++;
            }
            if (tries === 0) await recorder.shot(`about to catch a ${next.animal.species}`);
            try {
              await player.press(page);
            } catch (error) {
              // The last step can still end in the shop, which then lies over the button
              if (await leavePanel(page, recorder)) continue;
              throw error;
            }
            tries++;
            await page.waitForTimeout(600);
            if (tries === 1) await recorder.shot('the first try');
            await page.waitForTimeout(2500);
            recorder.saw(`tried a ${next.animal.species}, found so far: ${(await found(page)).length}`);
            targetSince = 0;
            continue;
          }
          const slow = player.sneaks && next.way.far < SNEAK_FROM;
          await walk(next.way.x, next.way.y, slow ? SNEAK_PUSH : 1);
          await page.waitForTimeout(STEP_MS);
        }
        await walk(0, 0, 0);
        await page.waitForTimeout(300);
        await leavePanel(page, recorder);
        await recorder.shot('after a minute');
        const species = await found(page);
        facts['tries to catch'] = tries;
        if (player.sneaks) facts['tries with a full ring'] = fullRings;
        facts['animals caught'] = (await page.locator('.hud-status').textContent())?.replace(/\D/g, '') || '0';
        facts['species found'] = species.join(', ') || 'none';

        for (const [key, name] of [['j', 'the field journal'], ['m', 'the missions'], ['r', 'the research'], ['e', 'the bait']] as const) {
          await page.keyboard.press(key);
          await page.waitForFunction(() => document.body.classList.contains('modal-open'));
          await page.waitForTimeout(500);
          await recorder.shot(name);
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.body.classList.contains('modal-open'));
        }

        await page.reload();
        await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
        facts['the journal is still there after a reload'] = (await found(page)).length === species.length;
        await page.waitForTimeout(1000);
        await recorder.shot('coming back after a reload');
        outcome = `played for a minute and found ${species.length} species in ${tries} tries`;
        finished = true;
      } catch (error) {
        recorder.saw(`stopped: ${String(error).split('\n')[0]}`);
        await recorder.shot('where it stopped').catch(() => {});
      } finally {
        const session = await recorder.finish({ outcome, finished, facts });
        // Everything else is written down for the fleet to judge. Only a game that can't be played fails.
        expect(session.crashes, 'uncaught errors').toEqual([]);
        expect(session.finished, session.outcome).toBe(true);
      }
    });
  });
}

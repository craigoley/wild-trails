// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShopPanel } from '../ShopPanel';
import { createBaitState } from '../../game/Bait';
import { createJournal } from '../../state/Journal';
import { addCredits } from '../../game/Economy';
import { BAIT, BAIT_ORDER, RESEARCH_GATED_BAITS, SHOP } from '../../utils/constants';

const baitIds = BAIT_ORDER.filter((id) => !RESEARCH_GATED_BAITS.includes(id));
const buttons = (): HTMLButtonElement[] => Array.from(document.querySelectorAll<HTMLButtonElement>('.shop-list button'));

beforeEach(() => {
  document.body.innerHTML = '';
});

function shop(credits: number, counts: Partial<Record<(typeof baitIds)[number], number>> = {}) {
  const journal = createJournal();
  addCredits(journal, credits);
  const bait = createBaitState();
  for (const [id, n] of Object.entries(counts)) bait.counts[id as (typeof baitIds)[number]] = n as number;
  const panel = new ShopPanel(document.body, vi.fn(), vi.fn());
  panel.refresh(journal, bait);
  panel.setOpen(true);
  return { journal, bait, panel };
}

describe('WILDTRAILS-T12 keepFocus in the shop', () => {
  it('WILDTRAILS-T12 buying with a key keeps the focus on the row', () => {
    const { bait } = shop(SHOP.baitPrice * 10, { [baitIds[1]]: 0 });
    const before = buttons();
    before[1].focus();
    expect(document.activeElement).toBe(before[1]);
    const count = bait.counts[baitIds[1]];
    before[1].click(); // a key press gives a click with a detail of 0
    expect(bait.counts[baitIds[1]]).toBe(count + 1);
    const after = buttons();
    expect(after[1]).not.toBe(before[1]); // the list was drawn again
    expect(document.activeElement).toBe(after[1]);
  });

  it('WILDTRAILS-T12 a full row passes the focus on', () => {
    const { bait } = shop(SHOP.baitPrice * 10, { [baitIds[1]]: BAIT.maxCount - 1 });
    const before = buttons();
    before[1].focus();
    before[1].click();
    expect(bait.counts[baitIds[1]]).toBe(BAIT.maxCount);
    const after = buttons();
    expect(after[1].disabled).toBe(true);
    const now = document.activeElement as HTMLButtonElement;
    expect(after).toContain(now);
    expect(now.disabled).toBe(false);
    expect(Math.abs(after.indexOf(now) - 1)).toBe(1); // the nearest enabled neighbour
  });

  it('WILDTRAILS-T12 a tap leaves the focus alone', () => {
    const { bait } = shop(SHOP.baitPrice * 10, { [baitIds[1]]: 0 });
    const before = buttons();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    before[1].dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(bait.counts[baitIds[1]]).toBe(1);
    expect(buttons()[1]).not.toBe(before[1]); // drawn again
    expect(document.activeElement).toBe(outside); // the focus did not move into the list

    // A tap on one row while the keys have the focus on another row must not hand the focus to that other row.
    const rows = buttons();
    rows[0].focus();
    expect(document.activeElement).toBe(rows[0]);
    const count = bait.counts[baitIds[2]];
    rows[2].dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(bait.counts[baitIds[2]]).toBe(count + 1);
    expect(buttons()[0]).not.toBe(rows[0]); // drawn again, the focused button is gone
    expect(buttons()).not.toContain(document.activeElement); // the focus was not moved onto a new button
  });
});

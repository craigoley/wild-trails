// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResearchPanel } from '../ResearchPanel';
import { completedResearchIds, groupResearchByArea } from '../researchGroups';
import { createJournal } from '../../state/Journal';
import type { Journal } from '../../state/Journal';
import { addCredits } from '../../game/Economy';
import { Controls } from '../../input/Controls';
import { RESEARCH_ORDER, RESEARCH_PROJECTS } from '../../utils/constants';

beforeEach(() => {
  document.body.innerHTML = '';
});

const finish = (j: Journal, id: string) => {
  j.research[id] = { started: true, progress: RESEARCH_PROJECTS[id].activityRequirement.count, completed: true };
};

// Reached the wetland (meadow always + wetland earned), with credits to spare.
const wetlandPlayer = () => {
  const j = createJournal();
  addCredits(j, 200);
  j.unlockedBiomes.push('wetland');
  return j;
};

const render = (j: Journal) => {
  const p = new ResearchPanel(document.body, vi.fn(), vi.fn());
  p.refresh(j);
  return p;
};
const sectionHeads = () =>
  [...document.querySelectorAll('.research-list > .research-area')].map((n) => n.textContent);
const openNames = () =>
  [...document.querySelectorAll('.research-list > .research-row .research-name')].map((n) => n.textContent);
const cardNamed = (name: string) =>
  [...document.querySelectorAll('.research-list > .research-row')].find(
    (r) => r.querySelector('.research-name')?.textContent === name,
  );

describe('WILDTRAILS-T24 research panel at a glance', () => {
  it('WILDTRAILS-T24 the pure grouping splits open and finished studies', () => {
    const j = wetlandPlayer();
    finish(j, 'study-after-dark');
    finish(j, 'study-hedgehog');
    expect(completedResearchIds(j)).toEqual(
      RESEARCH_ORDER.filter((id) => id === 'study-hedgehog' || id === 'study-after-dark'),
    );
    expect(completedResearchIds(createJournal())).toEqual([]);

    const groups = groupResearchByArea(j);
    const meadow = groups.find((g) => g.area === 'meadow')!;
    expect(meadow.visibleIds).toEqual(['study-hedgehog', 'study-after-dark']); // unchanged
    expect(meadow.openIds).toEqual([]);
    const wetland = groups.find((g) => g.area === 'wetland')!;
    expect(wetland.openIds).toEqual(wetland.visibleIds);
    expect(wetland.openIds).toContain('study-the-wetland');
  });

  it('WILDTRAILS-T24 finished studies fold into one Completed line', () => {
    const j = wetlandPlayer();
    finish(j, 'study-hedgehog');
    render(j);
    const fold = document.querySelector('details.research-completed') as HTMLDetailsElement;
    expect(fold).not.toBeNull();
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary.research-area')?.textContent).toBe('Completed · 1');
    const rows = fold.querySelectorAll('.research-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('.research-name')?.textContent).toBe('The Hedgehog at Dusk');
    expect(rows[0].querySelector('.research-done')?.textContent).toBe('Complete ✓');
    // short: no blurb, activity line or bar
    expect(rows[0].querySelector('.research-blurb, .research-activity, .research-progress')).toBeNull();
    // and it no longer has a full card in its land's section
    expect(openNames()).not.toContain('The Hedgehog at Dusk');
    expect(document.querySelectorAll('details.research-completed')).toHaveLength(1);

    finish(j, 'study-after-dark');
    document.body.innerHTML = '';
    render(j);
    expect(document.querySelector('details.research-completed summary')?.textContent).toBe('Completed · 2');

    // The line is closed on EVERY redraw, even after the player left it expanded: a Start redraw
    // and a Complete redraw (the study then moves into the fold) both rebuild it closed.
    document.body.innerHTML = '';
    const k = wetlandPlayer();
    finish(k, 'study-after-dark');
    k.research['study-hedgehog'] = {
      started: true,
      progress: RESEARCH_PROJECTS['study-hedgehog'].activityRequirement.count,
      completed: false,
    }; // ready to complete (no knowledge gate, no top-up)
    const onStart = vi.fn((id: string) => {
      k.research[id] = { started: true, progress: 0, completed: false };
      k.credits -= RESEARCH_PROJECTS[id].cost;
    });
    const onComplete = vi.fn((id: string) => {
      k.research[id].completed = true;
    });
    const panel = new ResearchPanel(document.body, onStart, onComplete);
    panel.refresh(k);
    const expand = () => {
      // what the browser does when the player opens it: set open, then fire `toggle`
      const d = document.querySelector('details.research-completed') as HTMLDetailsElement;
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
    };
    const pressNamed = (prefix: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('.research-list > .research-row button')]
        .find((b) => b.textContent?.startsWith(prefix) && !b.disabled)!
        .click();
    const foldNow = () => document.querySelector('details.research-completed') as HTMLDetailsElement;

    expand();
    pressNamed('Start');
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(foldNow().open).toBe(false);

    expand();
    pressNamed('Complete');
    expect(onComplete).toHaveBeenCalledWith('study-hedgehog');
    expect(document.querySelectorAll('details.research-completed')).toHaveLength(1);
    expect(foldNow().querySelector('summary')?.textContent).toBe('Completed · 2');
    expect(foldNow().open).toBe(false);
    expect(openNames()).not.toContain('The Hedgehog at Dusk');
    expect([...foldNow().querySelectorAll('.research-name')].map((n) => n.textContent)).toContain(
      'The Hedgehog at Dusk',
    );
  });

  it('WILDTRAILS-T24 Space on the Completed summary is left to the browser, not the catch key', () => {
    const controls = new Controls(document.body);
    const j = wetlandPlayer();
    finish(j, 'study-hedgehog');
    render(j);
    const summary = document.querySelector('details.research-completed summary') as HTMLElement;
    for (const key of [' ', 'Enter']) {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      summary.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
      summary.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    }
    expect(controls.intent.catchPressed).toBe(false);
    // the catch key itself is still live away from the summary
    const away = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    window.dispatchEvent(away);
    expect(away.defaultPrevented).toBe(true);
    expect(controls.intent.catchPressed).toBe(true);
  });

  it('WILDTRAILS-T24 no Completed line while nothing is finished', () => {
    render(wetlandPlayer());
    expect(document.querySelector('.research-completed')).toBeNull();
  });

  it('WILDTRAILS-T24 the panel opens on the studies left to do', () => {
    const j = wetlandPlayer();
    finish(j, 'study-hedgehog');
    finish(j, 'study-after-dark');
    render(j);
    // The reached Meadow has nothing left to do -> no section; the Wetland still shows its study.
    expect(sectionHeads()).not.toContain('Meadow');
    expect(sectionHeads()).toContain('Wetland');
    const wetlandCard = cardNamed(RESEARCH_PROJECTS['study-the-wetland'].name)!;
    expect(wetlandCard.querySelector('button.shop-buy')?.textContent).toContain('Start');
  });

  it('WILDTRAILS-T24 a started unfinished study stays shown', () => {
    const j = createJournal(); // highlands NOT reached
    j.research['study-the-uplands'] = { started: true, progress: 1, completed: false };
    render(j);
    const card = cardNamed('The Open Tops')!;
    expect(card).toBeDefined();
    expect(card.querySelector('.research-blurb')).not.toBeNull();
    expect(card.querySelector('.research-progress')).not.toBeNull();
  });

  it('WILDTRAILS-T24 the reach line for a locked land is kept', () => {
    const j = wetlandPlayer();
    finish(j, 'study-hedgehog');
    finish(j, 'study-after-dark');
    render(j);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Reach by completing ‘Highlands Access’ in the Wetland');
    expect(text).toContain('More lands ahead.');
  });
});

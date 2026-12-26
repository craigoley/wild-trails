// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import css from '../../style.css?raw';
import { TargetChip } from '../../rendering/TargetChip';
import {
  signatureSpecies,
  phaseSpecies,
  speciesForChallenge,
  targetForMission,
  chipName,
  catchCountsNow,
  speciesForResearch,
  targetWhereWhen,
  whereWhenLine,
  type CatchChallenge,
  type CatchTarget,
  type TargetWhereWhen,
} from '../catchTarget';
import { createJournal } from '../../state/Journal';
import {
  BIOMES,
  MISSIONS,
  MISSION_ORDER,
  SPECIES,
  SPECIES_ORDER,
  RESEARCH_PROJECTS,
  TARGET_CHIP,
  type BiomeId,
  type DayPhase,
  type SpeciesId,
} from '../../utils/constants';

/**
 * §HUD catch-target (i) — the PURE target resolver: every challenge → a displayable species + progress,
 * so the HUD can show "a portrait of WHAT to catch · 0/3". ⚠️ Display-only — reads existing mission/
 * research state, never touches catching. These pin the 5-kind mapping (3 name a species; biome/phase →
 * a representative) + the progress read. The thumbnail RENDER is device-validated (no WebGL in Node).
 */

describe('catchTarget — speciesForChallenge (the 5 kinds → a displayable species)', () => {
  it('the species-naming kinds return their own species', () => {
    expect(speciesForChallenge({ kind: 'catch-species', species: 'hedgehog' })).toBe('hedgehog');
    expect(speciesForChallenge({ kind: 'track-and-catch', species: 'badger' })).toBe('badger');
    expect(speciesForChallenge({ kind: 'research', species: 'redsquirrel' })).toBe('redsquirrel');
  });

  it('catch-in-biome → the biome SIGNATURE species (its first in SPECIES_ORDER)', () => {
    expect(speciesForChallenge({ kind: 'catch-in-biome', biome: 'meadow' })).toBe('fieldmouse');
    // and it's genuinely that biome's species:
    expect(SPECIES[signatureSpecies('woodland')].biome).toBe('woodland');
  });

  it('catch-in-timephase / catch-in-phase → a phase SPECIALIST (a dusk animal for a dusk challenge)', () => {
    const dusk = speciesForChallenge({ kind: 'catch-in-timephase', phase: 'dusk' });
    expect(SPECIES[dusk].activityWindow).toBe('dusk'); // a real dusk species, not the any-window mouse
    expect(speciesForChallenge({ kind: 'catch-in-phase', phase: 'night' })).toBe(phaseSpecies('night'));
  });

  it('⚠️ EVERY active mission resolves to a real species (every challenge is displayable)', () => {
    for (const id of MISSION_ORDER) {
      const s = speciesForChallenge(MISSIONS[id].requirement as CatchChallenge);
      expect(SPECIES_ORDER).toContain(s);
    }
  });
});

describe('catchTarget — targetForMission (species + live progress)', () => {
  it('reads the requirement count + the journal progress', () => {
    const id = MISSION_ORDER[0];
    const journal = createJournal();
    const t0 = targetForMission(id, journal)!;
    expect(t0.count).toBe(MISSIONS[id].requirement.count);
    expect(t0.progress).toBe(0);
    expect(SPECIES_ORDER).toContain(t0.species);

    journal.missions[id] = { progress: 2, completed: false };
    expect(targetForMission(id, journal)!.progress).toBe(2); // tracks the live progress
  });

  it('returns null for an unknown mission id', () => {
    expect(targetForMission('not-a-mission', createJournal())).toBeNull();
  });

  it('⚠️ reuses the `out` scratch when given (the no-per-frame-alloc contract for the render loop)', () => {
    const id = MISSION_ORDER[0];
    const journal = createJournal();
    const scratch: CatchTarget = { species: 'fieldmouse', progress: 0, count: 0 };
    const a = targetForMission(id, journal, scratch);
    const b = targetForMission(id, journal, scratch);
    expect(a).toBe(scratch); // filled the SAME object, not a new one
    expect(b).toBe(a); // every call reuses it → zero per-frame allocation
  });
});

describe('catchTarget — speciesForResearch (the named challenge’s species, else the activity rep)', () => {
  it('every research project resolves to a real species', () => {
    for (const id of Object.keys(RESEARCH_PROJECTS)) {
      const s = speciesForResearch(id);
      expect(s).not.toBeNull();
      expect(SPECIES_ORDER).toContain(s as SpeciesId);
    }
  });

  it('a knowledge-gated project portrays its mastery-challenge species', () => {
    // find a project with a knowledgeRequirement → it should portray that mission's species.
    const id = Object.keys(RESEARCH_PROJECTS).find((k) => RESEARCH_PROJECTS[k].knowledgeRequirement);
    if (id) {
      const km = RESEARCH_PROJECTS[id].knowledgeRequirement!;
      expect(speciesForResearch(id)).toBe(speciesForChallenge(MISSIONS[km].requirement as CatchChallenge));
    }
    expect(speciesForResearch('not-a-project')).toBeNull();
  });
});

/*
 * WILDTRAILS-T20 — what the player can READ on the chip, not only what the formatter returns. The chip is HTML, so the
 * frame loop's own calls (main.ts frame: targetForMission and targetWhereWhen into reused scratch, then
 * targetChip.update) render a real chip here, and its where-line is laid out against the rules src/style.css gives it
 * on that screen. Text-only zoom scales every font size and no px or vw length. jsdom does no layout, so a line's width
 * is taken at a fixed width per character: NARROW (half an em) is less than any of the HUD's bold faces, WIDE more.
 */
const NARROW = 0.5;
const WIDE = 0.7;
interface Viewport {
  width: number;
  height: number;
}
const DESKTOP: Viewport = { width: 1280, height: 800 };
const PHONE: Viewport = { width: 390, height: 844 };
const ZOOMS = [1, 1.5, 2];
const PHASES: DayPhase[] = ['dawn', 'day', 'dusk', 'night'];
const BIOME_IDS = Object.keys(BIOMES) as BiomeId[];
type Decls = Record<string, string>;

/** Does an `@media` prelude hold on `screen`? A width or height test is evaluated; a preference (reduced motion) counts
 *  as holding, because the line must be readable under either setting. Other at-rules hold. */
function holds(prelude: string, screen: Viewport): boolean {
  if (!prelude.startsWith('@media')) return true;
  return prelude
    .slice('@media'.length)
    .split(/\band\b/)
    .every((part) => {
      const m = part.match(/\(\s*(min|max)-(width|height)\s*:\s*(\d+(?:\.\d+)?)px\s*\)/);
      if (!m) return true;
      const size = screen[m[2] as keyof Viewport];
      return m[1] === 'min' ? size >= Number(m[3]) : size <= Number(m[3]);
    });
}

/** Every declaration for exactly `selector` that applies on `screen`, in sheet order (a later one wins, as in the
 *  cascade for rules of one selector). */
function declsFor(sheet: string, selector: string, screen: Viewport): Decls {
  const src = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: Decls = {};
  const open: string[] = [];
  for (let at = 0; at < src.length; ) {
    const brace = src.indexOf('{', at);
    const close = src.indexOf('}', at);
    if (close < 0) break;
    if (brace < 0 || close < brace) {
      open.pop(); // the end of an @media or @keyframes block
      at = close + 1;
      continue;
    }
    const prelude = src.slice(at, brace).trim();
    if (prelude.startsWith('@')) {
      open.push(prelude);
      at = brace + 1;
      continue;
    }
    const end = src.indexOf('}', brace);
    if (open.every((p) => holds(p, screen)) && prelude.split(',').map((s) => s.trim()).includes(selector)) {
      for (const decl of src.slice(brace + 1, end).split(';')) {
        const colon = decl.indexOf(':');
        if (colon > 0) found[decl.slice(0, colon).trim()] = decl.slice(colon + 1).trim();
      }
    }
    at = end + 1;
  }
  return found;
}

function need(decls: Decls, property: string): string {
  const value = decls[property];
  if (value === undefined) throw new Error(`no ${property} for the chip`);
  return value;
}

/** The value of a :root custom property, as written. */
function rootValue(sheet: string, name: string): string {
  const value = sheet.match(new RegExp(`\\n {2}${name}: ([^;]+);`))?.[1];
  if (value === undefined) throw new Error(`no :root value for ${name}`);
  return value;
}

/** A CSS length (px, vw, a plain number, var() or calc() of those) in px, on a screen `screen` px wide. */
function length(value: string, sheet: string, screen: number): number {
  const v = value.trim();
  const number = v.match(/^(-?\d+(?:\.\d+)?)(px|vw)?$/);
  if (number) return Number(number[1]) * (number[2] === 'vw' ? screen / 100 : 1);
  const name = v.match(/^var\((--[a-z-]+)\)$/)?.[1];
  if (name) return length(rootValue(sheet, name), sheet, screen);
  const inner = v.match(/^calc\((.*)\)$/)?.[1];
  if (inner === undefined) throw new Error(`cannot read the length ${value}`);
  const tokens = inner.match(/var\(--[a-z-]+\)|calc\((?:[^()]|\([^()]*\))*\)|-?\d+(?:\.\d+)?(?:px|vw)?|[+*-]/g) ?? [];
  if (tokens.join('') !== inner.replace(/\s+/g, '')) throw new Error(`cannot read the length ${value}`);
  let at = 0;
  const product = (): number => {
    let result = length(tokens[at++], sheet, screen);
    while (tokens[at] === '*') {
      at++;
      result *= length(tokens[at++], sheet, screen);
    }
    return result;
  };
  let sum = product();
  while (tokens[at] === '+' || tokens[at] === '-') sum += (tokens[at++] === '+' ? 1 : -1) * product();
  if (at !== tokens.length) throw new Error(`cannot read the length ${value}`);
  return sum;
}

/** How the where-line is laid out: the text column's width, the font size, how many lines show (Infinity: all), and
 *  whether it is held to one line and cut there. */
interface ChipLayout {
  width: number;
  font: number;
  rows: number;
  oneLine: boolean;
  cut: boolean;
}

const CLIPPING = /^(hidden|clip|auto|scroll)$/;
const clipsY = (d: Decls): boolean => CLIPPING.test(d['overflow-y'] ?? (d.overflow ?? 'visible').split(/\s+/).pop()!);
const clipsX = (d: Decls): boolean => CLIPPING.test(d['overflow-x'] ?? (d.overflow ?? 'visible').split(/\s+/)[0]);
const heightCaps = (d: Decls): string[] =>
  [d['max-height'], d.height].filter((v): v is string => v !== undefined && v !== 'none' && v !== 'auto');
const lineClamp = (d: Decls): number => Number(d['-webkit-line-clamp'] ?? d['line-clamp']);

function chipLayout(sheet: string, screen: Viewport, zoom: number): ChipLayout {
  const px = (value: string): number => length(value.trim().split(/\s+/)[0], sheet, screen.width);
  const chip = declsFor(sheet, '.hud-target', screen);
  const [padTop, padRight = padTop, , padLeft = padRight] = need(chip, 'padding')
    .split(/\s+/)
    .map((v) => px(v));
  const thumb = px(need(declsFor(sheet, '.hud-target .species-thumb', screen), 'width'));
  // The chip is border-box, so its max-width holds the border, the padding, the thumb and the gap besides the text.
  const cap = length(need(chip, 'max-width'), sheet, screen.width);
  const width = cap - 2 * px(need(chip, 'border')) - padLeft - padRight - thumb - px(need(chip, 'gap'));
  const where = declsFor(sheet, '.hud-target-where', screen);
  const font = px(need(where, 'font-size')) * zoom;
  const lh = where['line-height'];
  const lineHeight =
    lh === undefined || lh === 'normal' ? 1.2 * font : lh.endsWith('px') ? px(lh) * zoom : Number(lh) * font;
  let rows = Infinity;
  if (clipsY(where)) {
    if (lineClamp(where) > 0) rows = Math.min(rows, lineClamp(where));
    for (const cap of heightCaps(where)) {
      const capPx = cap.endsWith('em') && !cap.endsWith('rem') ? parseFloat(cap) * font : px(cap);
      rows = Math.min(rows, Math.floor(capPx / lineHeight));
    }
  }
  // The text column and the chip hold the line too. If either cuts at a height, the line counts as cut (the test then
  // names it) rather than guessing how much of that box the name and the count take.
  for (const box of ['.hud-target-text', '.hud-target']) {
    const d = declsFor(sheet, box, screen);
    if (clipsY(d) && (heightCaps(d).length > 0 || lineClamp(d) > 0)) rows = 0;
  }
  const oneLine = /nowrap|^pre$/.test(where['white-space'] ?? '');
  const cut = clipsX(where) || where['text-overflow'] === 'ellipsis';
  return { width, font, rows, oneLine, cut };
}

/** Greedy word wrap at `fit` characters a line; a word longer than a line breaks (overflow-wrap: anywhere). Each line
 *  is given by the offset in `text` where it ends. */
function wrap(text: string, fit: number): number[] {
  const ends: number[] = [];
  let lineStart = -1; // -1 while the line is empty
  let lineEnd = 0;
  for (const word of text.matchAll(/\S+/g)) {
    let start = word.index ?? 0;
    const end = start + word[0].length;
    if (lineStart >= 0 && end - lineStart <= fit) {
      lineEnd = end;
      continue;
    }
    if (lineStart >= 0) ends.push(lineEnd);
    while (end - start > fit) {
      ends.push(start + fit);
      start += fit;
    }
    lineStart = start;
    lineEnd = end;
  }
  if (lineStart >= 0) ends.push(lineEnd);
  return ends;
}

/** How many lines `text` takes in the chip's where-line at `perEm` em a character, and the part a player can read. */
function readable(text: string, layout: ChipLayout, perEm: number): { lines: number; shown: string } {
  const fit = Math.max(1, Math.floor(layout.width / (layout.font * perEm)));
  if (layout.oneLine) return { lines: 1, shown: layout.cut && text.length > fit ? text.slice(0, fit - 1) : text };
  const ends = wrap(text, fit);
  const rows = layout.rows;
  return { lines: ends.length, shown: rows >= ends.length ? text : rows <= 0 ? '' : text.slice(0, ends[rows - 1]) };
}

const frameJournal = createJournal();
const frameTarget: CatchTarget = { species: 'fieldmouse', progress: 0, count: 0 };
const frameWhereWhen: TargetWhereWhen = { where: null, when: null };

/** One frame of main.ts's loop for a tracked mission: targetForMission and targetWhereWhen into reused scratch, then
 *  targetChip.update. Returns what targetWhereWhen handed the chip. */
function renderFrame(chip: TargetChip, missionId: string, biome: BiomeId, phase: DayPhase): TargetWhereWhen | null {
  const target = targetForMission(missionId, frameJournal, frameTarget);
  const ww = targetWhereWhen(missionId, biome, phase, frameWhereWhen);
  chip.update(target, null, false, ww);
  return ww;
}

/** A fresh chip in an empty page, and its button. */
function mountChip(): { chip: TargetChip; el: HTMLElement } {
  document.body.innerHTML = '';
  const chip = new TargetChip(document.body);
  return { chip, el: document.querySelector('.hud-target') as HTMLElement };
}

/** The two-line clamp the review found on `.hud-target-where` (src/style.css:1902 at the reviewed head). It is laid
 *  over the shipped sheet only to show that this measure sees what such a clamp hides. */
const REVIEWED_CLAMP =
  '\n.hud-target-where {\n  display: -webkit-box;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 2;\n  overflow: hidden;\n}\n';

/** The review's case: the player tracks The Hunter Wakes (research: the lion, at night) on a frame that is not night,
 *  outside the Savanna, on a wide screen at 150% text-only zoom. The chip must show the whole "African Savanna · out
 *  at night" line, the time included. */
function expectLionHintReadable(): void {
  const mission = 'savanna-hunt';
  expect(MISSIONS[mission].title).toBe('The Hunter Wakes');
  expect(MISSIONS[mission].requirement).toMatchObject({ kind: 'research', species: 'lion', phase: 'night' });
  const full = BIOMES.savanna.displayName + TARGET_CHIP.separator + TARGET_CHIP.when.night;
  expect(full).toBe('African Savanna · out at night');
  const wide = chipLayout(css, DESKTOP, 1.5);
  const clamped = chipLayout(css + REVIEWED_CLAMP, DESKTOP, 1.5);
  const { chip, el } = mountChip();
  let frames = 0;
  for (const biome of BIOME_IDS) {
    if (biome === 'savanna') continue;
    for (const phase of PHASES) {
      if (phase === 'night') continue;
      renderFrame(chip, mission, biome, phase);
      const at = `The Hunter Wakes in ${biome} at ${phase}, 1280px wide, 150% text`;
      const line = el.querySelector('.hud-target-where')?.textContent ?? '';
      expect(line, at).toBe(full);
      expect(el.getAttribute('aria-label'), at).toContain(full);
      // Even at the narrowest letters the line takes three lines of the wide chip's text column...
      expect(readable(line, wide, NARROW).lines, at).toBeGreaterThan(2);
      // ...and all of them show, at the narrowest and the widest letters.
      for (const perEm of [NARROW, WIDE]) expect(readable(line, wide, perEm).shown, `${at}, ${perEm} em`).toBe(full);
      // The reviewed head's two-line clamp would cut "out at night" off; this measure sees that.
      expect(readable(line, clamped, NARROW).shown, at).not.toContain(TARGET_CHIP.when.night);
      frames++;
    }
  }
  expect(frames).toBeGreaterThan(0);
  document.body.innerHTML = '';
}

/** Every layout the line must fit: a phone and a wide screen, at 100%, 150% and 200% text. */
function everyLayout(): { at: string; layout: ChipLayout }[] {
  return [DESKTOP, PHONE].flatMap((screen) =>
    ZOOMS.map((zoom) => ({ at: `${screen.width}px wide, ${zoom * 100}% text`, layout: chipLayout(css, screen, zoom) })),
  );
}

describe('WILDTRAILS-T20 where and when on the chip', () => {
  const fresh = (): TargetWhereWhen => ({ where: null, when: null });
  const find = (pick: (r: (typeof MISSIONS)[string]['requirement']) => boolean): string => {
    const id = MISSION_ORDER.find((m) => pick(MISSIONS[m].requirement));
    if (!id) throw new Error('no mission of that shape');
    return id;
  };
  /** A phase the species is out in. */
  const outPhase = (sp: SpeciesId): DayPhase => (SPECIES[sp].activityWindow === 'any' ? 'day' : SPECIES[sp].activityWindow);

  it('WILDTRAILS-T20 a target from another land names that land', () => {
    const id = find((r) => r.kind === 'catch-species' && SPECIES[r.species].biome !== 'meadow');
    const sp = (MISSIONS[id].requirement as { species: SpeciesId }).species;
    const home = SPECIES[sp].biome;
    const ww = targetWhereWhen(id, 'meadow', outPhase(sp), fresh())!;
    expect(ww.where).toBe(home);
    expect(whereWhenLine(ww)).toContain(BIOMES[home].displayName);
    // a catch-in-biome mission for another land names that land too
    const bid = find((r) => r.kind === 'catch-in-biome' && r.biome !== 'meadow');
    const biome = (MISSIONS[bid].requirement as { biome: BiomeId }).biome;
    expect(targetWhereWhen(bid, 'meadow', 'day', fresh())!.where).toBe(biome);
  });

  it('WILDTRAILS-T20 a target not out now says when it is out', () => {
    const id = find((r) => r.kind === 'catch-species' && SPECIES[r.species].activityWindow === 'night');
    const sp = (MISSIONS[id].requirement as { species: SpeciesId }).species;
    const home = SPECIES[sp].biome;
    const ww = targetWhereWhen(id, home, 'day', fresh())!;
    expect(ww).toEqual({ where: null, when: 'night' });
    expect(whereWhenLine(ww)).toBe(TARGET_CHIP.when.night);
    expect(targetWhereWhen(id, home, 'night', fresh())).toEqual({ where: null, when: null }); // out now → nothing
    // land and time join with the separator
    const elsewhere: BiomeId = home === 'meadow' ? 'woodland' : 'meadow';
    expect(whereWhenLine(targetWhereWhen(id, elsewhere, 'day', fresh()))).toBe(
      BIOMES[home].displayName + TARGET_CHIP.separator + TARGET_CHIP.when.night,
    );

    // What the player reads: the review's Lion chip at 150% text on a wide screen shows the whole line...
    expectLionHintReadable();
    // ...and so does every mission's target that is not out now, in every land and phase, on a phone and a wide
    // screen at 100%, 150% and 200% text: the chip's line ends with the time, and none of it is cut off.
    const layouts = everyLayout();
    const { chip, el } = mountChip();
    let frames = 0;
    for (const mid of MISSION_ORDER) {
      for (const biome of BIOME_IDS) {
        for (const phase of PHASES) {
          const ww = renderFrame(chip, mid, biome, phase);
          if (!ww?.when) continue;
          const line = el.querySelector('.hud-target-where')?.textContent ?? '';
          expect(line, `${mid} in ${biome} at ${phase}`).toBe(whereWhenLine(ww));
          expect(line.endsWith(TARGET_CHIP.when[ww.when]), `${mid} in ${biome} at ${phase}`).toBe(true);
          for (const { at, layout } of layouts) {
            for (const perEm of [NARROW, WIDE]) {
              expect(readable(line, layout, perEm).shown, `${mid} in ${biome} at ${phase}, ${at}`).toBe(line);
            }
          }
          frames++;
        }
      }
    }
    expect(frames).toBeGreaterThan(0);
    document.body.innerHTML = '';
  });

  it('WILDTRAILS-T20 a target here and out now adds no line', () => {
    let checked = 0;
    for (const id of MISSION_ORDER) {
      const r = MISSIONS[id].requirement;
      if (r.kind !== 'catch-species' && r.kind !== 'track-and-catch') continue;
      const ww = targetWhereWhen(id, SPECIES[r.species].biome, outPhase(r.species), fresh())!;
      expect(ww).toEqual({ where: null, when: null });
      expect(whereWhenLine(ww)).toBe('');
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    expect(whereWhenLine(null)).toBe('');
    expect(targetWhereWhen('not-a-mission', 'meadow', 'day', fresh())).toBeNull();
  });

  it('WILDTRAILS-T20 a time-of-day mission names its time and no land', () => {
    const id = find((r) => r.kind === 'catch-in-timephase' && r.phase === 'dusk');
    expect(targetWhereWhen(id, 'coast', 'day', fresh())).toEqual({ where: null, when: 'dusk' });
    expect(targetWhereWhen(id, 'coast', 'dusk', fresh())).toEqual({ where: null, when: null });
    // a land mission names its land and never a time
    const bid = find((r) => r.kind === 'catch-in-biome');
    const biome = (MISSIONS[bid].requirement as { biome: BiomeId }).biome;
    const other: BiomeId = biome === 'meadow' ? 'woodland' : 'meadow';
    for (const phase of PHASES) {
      expect(targetWhereWhen(bid, other, phase, fresh())).toEqual({ where: biome, when: null });
    }
  });

  it('WILDTRAILS-T20 a research time and the cave are read right', () => {
    const rid = find((r) => r.kind === 'research' && r.phase === 'night');
    const rsp = (MISSIONS[rid].requirement as { species: SpeciesId }).species;
    expect(targetWhereWhen(rid, SPECIES[rsp].biome, 'day', fresh())!.when).toBe('night'); // the condition's time
    expect(targetWhereWhen(rid, SPECIES[rsp].biome, 'night', fresh())!.when).toBeNull();
    // What the player reads: The Hunter Wakes (the lion, at night) on a non-night frame outside the Savanna, at 150%
    // text on a wide screen, shows its whole condition on the chip...
    expectLionHintReadable();
    // ...and so does every research challenge with a time condition, in every land, on every frame not at that time,
    // on a phone and a wide screen at 100%, 150% and 200% text.
    const layouts = everyLayout();
    const { chip, el } = mountChip();
    const timed: string[] = [];
    for (const mid of MISSION_ORDER) {
      const req = MISSIONS[mid].requirement;
      if (req.kind !== 'research' || req.phase === undefined) continue;
      const time: DayPhase = req.phase;
      timed.push(mid);
      for (const biome of BIOME_IDS) {
        for (const phase of PHASES) {
          if (phase === time) continue;
          const ww = renderFrame(chip, mid, biome, phase)!;
          expect(ww.when, `${mid} in ${biome} at ${phase}`).toBe(time);
          const line = el.querySelector('.hud-target-where')?.textContent ?? '';
          expect(line.endsWith(TARGET_CHIP.when[time]), `${mid} in ${biome} at ${phase}`).toBe(true);
          expect(el.getAttribute('aria-label'), `${mid} in ${biome} at ${phase}`).toContain(line);
          for (const { at, layout } of layouts) {
            for (const perEm of [NARROW, WIDE]) {
              expect(readable(line, layout, perEm).shown, `${mid} in ${biome} at ${phase}, ${at}`).toBe(line);
            }
          }
        }
      }
    }
    expect(timed).toContain('savanna-hunt');
    document.body.innerHTML = '';
    // a cave animal is never said to be out later
    // (no shipped mission names a cave animal yet, so a temporary entry stands in; the rule reads MISSIONS live)
    const caveSpecies = SPECIES_ORDER.filter((s) => SPECIES[s].biome === 'cave');
    expect(caveSpecies.length).toBeGreaterThan(0);
    const probe = 'wt20-cave-probe';
    const base = MISSIONS[rid];
    try {
      for (const species of caveSpecies) {
        MISSIONS[probe] = { ...base, id: probe, requirement: { kind: 'catch-species', species, count: 1 } };
        expect(SPECIES[species].activityWindow).toBe('any');
        for (const phase of PHASES) {
          expect(targetWhereWhen(probe, 'cave', phase, fresh())).toEqual({ where: null, when: null });
        }
        expect(targetWhereWhen(probe, 'meadow', 'day', fresh())).toEqual({ where: 'cave', when: null });
      }
    } finally {
      delete MISSIONS[probe];
    }
  });

  it('WILDTRAILS-T20 the chip still names the same animal and count for every mission', () => {
    const journal = createJournal();
    const scratch = fresh();
    for (const id of MISSION_ORDER) {
      const before = targetForMission(id, journal)!;
      targetWhereWhen(id, 'meadow', 'day', scratch);
      const after = targetForMission(id, journal)!;
      expect(after).toEqual(before);
      expect(after.species).toBe(speciesForChallenge(MISSIONS[id].requirement as CatchChallenge));
      expect(after.count).toBe(MISSIONS[id].requirement.count);
    }
    expect(targetWhereWhen(MISSION_ORDER[0], 'meadow', 'day', scratch)).toBe(scratch); // reuses `out`
  });
});

describe('WILDTRAILS-T40 chipName and the any-animal flag', () => {
  it('WILDTRAILS-T40 chipName says Any animal only when any animal counts', () => {
    expect(chipName({ species: 'hedgehog', progress: 0, count: 1, anyAnimal: true })).toBe(TARGET_CHIP.anyAnimal);
    expect(chipName({ species: 'hedgehog', progress: 0, count: 1, anyAnimal: false })).toBe(SPECIES.hedgehog.displayName);
    expect(chipName({ species: 'hedgehog', progress: 0, count: 1 })).toBe(SPECIES.hedgehog.displayName);
  });

  it('WILDTRAILS-T40 only land and time-of-day missions count any animal, fresh or reused', () => {
    const journal = createJournal();
    const scratch: CatchTarget = { species: 'hedgehog', progress: 0, count: 0 };
    for (const id of MISSION_ORDER) {
      const kind = MISSIONS[id].requirement.kind;
      const want = kind === 'catch-in-biome' || kind === 'catch-in-timephase';
      expect(targetForMission(id, journal)!.anyAnimal, id).toBe(want);
      expect(targetForMission(id, journal, scratch)!.anyAnimal, id).toBe(want); // the reused object is reset each call
    }
  });

  it('WILDTRAILS-T40 every mission still resolves to the same species and count', () => {
    const journal = createJournal();
    for (const id of MISSION_ORDER) {
      const t = targetForMission(id, journal)!;
      expect(t.species, id).toBe(speciesForChallenge(MISSIONS[id].requirement as CatchChallenge));
      expect(t.count, id).toBe(MISSIONS[id].requirement.count);
      expect(t.progress, id).toBe(0);
    }
  });
});

describe('WILDTRAILS-T42 what counts for the near pulse', () => {
  const PHASES: DayPhase[] = ['dawn', 'day', 'dusk', 'night'];
  const idOf = (kind: string, pick: (r: CatchChallenge) => boolean = () => true): string =>
    MISSION_ORDER.find((m) => MISSIONS[m].requirement.kind === kind && pick(MISSIONS[m].requirement as CatchChallenge))!;

  it('WILDTRAILS-T42 on a land mission every animal of that land counts', () => {
    const id = MISSION_ORDER[0];
    const req = MISSIONS[id].requirement;
    expect(req.kind).toBe('catch-in-biome');
    if (req.kind !== 'catch-in-biome') return;
    for (const sp of SPECIES_ORDER) {
      for (const ph of PHASES) expect(catchCountsNow(id, sp, req.biome, ph), `${sp} ${ph}`).toBe(true);
    }
    expect(catchCountsNow(id, 'rabbit' as SpeciesId, req.biome, 'day')).toBe(true); // not only the stand-in
  });

  it('WILDTRAILS-T42 a land mission counts nothing in another land', () => {
    const id = MISSION_ORDER[0];
    const req = MISSIONS[id].requirement;
    if (req.kind !== 'catch-in-biome') throw new Error('first mission is a land mission');
    const others = (Object.keys(BIOMES) as BiomeId[]).filter((b) => b !== req.biome);
    expect(others.length).toBeGreaterThan(0);
    for (const b of others) for (const sp of SPECIES_ORDER) expect(catchCountsNow(id, sp, b, 'day'), `${sp} in ${b}`).toBe(false);
  });

  it('WILDTRAILS-T42 a time-of-day mission counts any animal only at that time', () => {
    const id = idOf('catch-in-timephase', (r) => r.kind === 'catch-in-timephase' && r.phase === 'dawn');
    const lands = Object.keys(BIOMES) as BiomeId[];
    for (const sp of SPECIES_ORDER) {
      for (const b of lands) {
        expect(catchCountsNow(id, sp, b, 'dawn'), `${sp} ${b} dawn`).toBe(true);
        expect(catchCountsNow(id, sp, b, 'day'), `${sp} ${b} day`).toBe(false);
      }
    }
  });

  it('WILDTRAILS-T42 a species mission still counts only its species', () => {
    let checked = 0;
    for (const id of MISSION_ORDER) {
      const r = MISSIONS[id].requirement;
      if (r.kind !== 'catch-species' && r.kind !== 'track-and-catch' && r.kind !== 'research') continue;
      for (const sp of SPECIES_ORDER) {
        for (const b of Object.keys(BIOMES) as BiomeId[]) {
          expect(catchCountsNow(id, sp, b, 'day'), `${id} ${sp}`).toBe(sp === r.species);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    expect(catchCountsNow('no-such-mission', SPECIES_ORDER[0], 'meadow', 'day')).toBe(false);
  });

  it('WILDTRAILS-T42 every mission still resolves to the same target', () => {
    const journal = createJournal();
    for (const id of MISSION_ORDER) {
      const t = targetForMission(id, journal)!;
      const r = MISSIONS[id].requirement;
      expect(t.species, id).toBe(speciesForChallenge(r as CatchChallenge));
      expect(t.count, id).toBe(r.count);
      expect(t.progress, id).toBe(0);
      expect(t.anyAnimal, id).toBe(r.kind === 'catch-in-biome' || r.kind === 'catch-in-timephase');
    }
  });
});

/**
 * The Field Journal overlay — the educational payload. An HTML panel (crisp,
 * accessible text) that shows the full Meadow roster: a CARD for each caught
 * species (confirming what play taught — diet, habitat, activity + a short "did
 * you know") with its catch count + first-caught date, and a dimmed "???"
 * SILHOUETTE for each not-yet-recorded species (the visible gap that pulls — §5.5).
 * A header counts "X of N recorded" (§4.3 census reframe — a record, not a tally).
 *
 * READS the journal + the static species DATA; never mutates. Procedural,
 * zero-asset (CSS silhouettes — no image files). DOM lives here in the rendering
 * layer, never in src/game/.
 */

import type { Journal } from '../state/Journal';
import { foundCount, isFound } from '../state/Journal';
import { addOverlayDismiss } from './overlayDismiss';
import { onPress } from '../utils/press';
import { speciesThumbHtml } from './speciesPortrait';
import { groupSpeciesByBiome, missingClue } from './journalGroups';
import { unlockedResearchLayers } from '../game/Research';
import { thrivingForBiome, thrivingWord } from '../game/Thriving';
import {
  ACTIVITY_LABEL,
  CAVE_ACTIVITY_LABEL,
  BAIT_DISPLAY,
  BIOMES,
  type BiomeId,
  PANEL_LABELS,
  SPECIES,
  SPECIES_INFO,
  SPECIES_ORDER,
  SEASONAL_NOTE,
  type SpeciesId,
} from '../utils/constants';

type ThumbUrl = (species: SpeciesId) => string | null;

export class JournalPanel {
  private readonly root: HTMLDivElement;
  private readonly header: HTMLDivElement;
  private readonly grid: HTMLDivElement;
  private open = false;
  /** Cheap rebuild guard: the content only changes when found/counts change. */
  private signature = '';
  /** Species ids whose "Field notes" fold the player opened — survives the rebuild after a catch. */
  private readonly openCards = new Set<string>();
  /** The lands the player has open — before any showLand, the Meadow. refresh() applies it on every rebuild,
   *  so a rebuild never folds a land the player opened. Read only: nothing is saved. */
  private readonly openLands = new Set<BiomeId>(['meadow']);
  /** Each land's header and the cards right after it, as last built — what applyLands() folds. */
  private lands: { biome: BiomeId; head: HTMLButtonElement; cards: HTMLElement[] }[] = [];
  /** The cached species-thumbnail getter (the RTT, from main); the colour swatch until wired. */
  private thumbUrl: ThumbUrl = () => null;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'journal-overlay';
    this.root.style.display = 'none';

    const panel = document.createElement('div');
    panel.className = 'journal-panel';
    this.root.appendChild(panel);

    // NON-scrolling header BAR (title + the ✕) — stays put while the body scrolls,
    // so the close target never scrolls away on touch (Plan #7/#16 follow-up). The
    // title is its own element (refresh sets THAT, so it can't wipe the ✕).
    const headerBar = document.createElement('div');
    headerBar.className = 'journal-header';
    panel.appendChild(headerBar);

    this.header = document.createElement('div');
    this.header.className = 'journal-title';
    headerBar.appendChild(this.header);

    // Dedicated SCROLL BODY (flex:1; min-height:0 — the iOS scroll enabler). The
    // grid lives inside it so it scrolls within the bounded panel, not past it.
    const scroll = document.createElement('div');
    scroll.className = 'journal-scroll';
    panel.appendChild(scroll);

    this.grid = document.createElement('div');
    this.grid.className = 'journal-grid';
    scroll.appendChild(this.grid);

    // Close paths (✕ / backdrop tap / Escape). The ✕ mounts in the fixed header bar
    // (not the scroll body) so it's always visible + thumb-reachable on mobile.
    addOverlayDismiss(this.root, panel, () => this.open, () => this.setOpen(false), headerBar);

    container.appendChild(this.root);
  }

  setOpen(open: boolean): void {
    this.open = open;
    this.root.style.display = open ? 'flex' : 'none';
  }

  isOpen(): boolean {
    return this.open;
  }

  /** Wire the species-portrait getter and show the portraits of the open lands. */
  setThumbnails(thumbUrl: ThumbUrl): void {
    this.thumbUrl = thumbUrl;
    this.applyLands();
  }

  /** Rebuild the roster from the journal — but only when it actually changed (a
   *  cheap signature of found-state + counts), so an open panel costs nothing
   *  per frame. */
  refresh(journal: Journal): void {
    const sig =
      SPECIES_ORDER.map((id) => {
        const rec = journal.species[id];
        return rec ? `${id}:${rec.catchCount}` : `${id}:-`;
      }).join('|') +
      `|u${journal.unlockedBiomes.join(',')}` + // re-render when a biome unlocks (locked header)
      `|r${[...unlockedResearchLayers(journal)].sort().join(',')}` + // ...and when a research layer unlocks (R0b)
      `|rc${Object.values(journal.research).filter((r) => r.completed).length}`; // ...and on research completion (TL1 thriving word)
    if (sig === this.signature) return;
    this.signature = sig;

    // §4.3 census reframe — "recorded" (a naturalist's record), not "found" (a collection tally).
    this.header.textContent = `Field Journal — ${foundCount(journal)} of ${SPECIES_ORDER.length} ${PANEL_LABELS.recordedWord}`;

    // Grouped by biome (presentation only — groupSpeciesByBiome is pure). Each
    // biome gets a header with its found/total; undiscovered species still render
    // as silhouettes (names never leaked), and locked biomes are marked.
    this.grid.replaceChildren();
    this.lands = [];
    for (const g of groupSpeciesByBiome(journal)) {
      // A land header is a button: a tap, Enter or Space opens or folds that land (its cards stay in the grid, hidden).
      const head = document.createElement('button');
      head.type = 'button';
      head.className = `journal-biome${g.unlocked ? '' : ' locked'}`;
      // §4.3 census reframe — a fully-studied biome reads as COMPREHENSION ("known"), not a perfect
      // score ("5 of 5"): you've come to know the place. The count still pulls while there's a gap;
      // a locked biome keeps its score ("· locked") — you haven't come to know it yet.
      const known = g.unlocked && g.total > 0 && g.found === g.total;
      const tally = known
        ? PANEL_LABELS.biomeKnown
        : `${g.found} of ${g.total}${g.unlocked ? '' : PANEL_LABELS.lockedSuffix}`;
      head.textContent = `${g.displayName} — ${tally}`;
      // §4.3 TL1 — a soft qualitative "thriving" word (quiet/waking/alive/flourishing) for an
      // unlocked biome: how alive your study has made it. No number, no meter — a gentle touch.
      if (g.unlocked) {
        const word = document.createElement('span');
        word.className = 'journal-thriving';
        word.textContent = thrivingWord(thrivingForBiome(journal, g.biome));
        head.appendChild(word);
      }
      this.grid.appendChild(head);
      const cards: HTMLElement[] = [];
      for (const id of g.ids) {
        const el = isFound(journal, id)
          ? JournalPanel.card(id, journal, this.openCards)
          : JournalPanel.silhouette(id, g.unlocked);
        cards.push(el);
        this.grid.appendChild(el);
      }
      onPress(head, () => {
        if (this.openLands.has(g.biome)) this.openLands.delete(g.biome);
        else this.openLands.add(g.biome);
        this.applyLands();
      });
      this.lands.push({ biome: g.biome, head, cards });
    }
    this.applyLands();
  }

  /** Open the journal on one land: it becomes the only open land, every other folds to its header line. */
  showLand(biome: BiomeId): void {
    this.openLands.clear();
    this.openLands.add(biome);
    this.applyLands();
  }

  /** Apply the open set to the built grid: aria-expanded on each header, `hidden` on a folded land's cards.
   *  Portraits are drawn only for an open land of a panel that is shown: a first drawing reads the GPU back, which must
   *  not happen at boot or on the frame of a catch, and a full journal never draws every animal at once. */
  private applyLands(): void {
    for (const land of this.lands) {
      const open = this.openLands.has(land.biome);
      land.head.setAttribute('aria-expanded', String(open));
      for (const el of land.cards) {
        el.hidden = !open;
        const portrait = open && this.open ? el.querySelector<HTMLElement>('.card-portrait') : null;
        if (!portrait) continue;
        const species = portrait.dataset.species as SpeciesId;
        portrait.innerHTML = speciesThumbHtml(species, this.thumbUrl(species));
      }
    }
  }

  /** A filled species card. */
  private static card(id: string, journal: Journal, openCards: Set<string>): HTMLDivElement {
    const def = SPECIES[id as keyof typeof SPECIES];
    const rec = journal.species[id]!;
    const card = document.createElement('div');
    card.className = 'journal-card';

    // Filled by applyLands() when the land is open.
    const portrait = document.createElement('div');
    portrait.className = 'card-portrait';
    portrait.dataset.species = id;
    card.appendChild(portrait);

    const body = document.createElement('div');
    body.className = 'card-body';
    const date = new Date(rec.firstCaughtAt).toLocaleDateString();
    const info = SPECIES_INFO[id as keyof typeof SPECIES_INFO];
    // A field-guide PAGE, not a flashcard (§4.1a, P2): the field note SYNTHESIS leads
    // (when + diet + habitat + behaviour -> "look there, then"); the discrete facts
    // stay below as a quiet at-a-glance reference.
    // Read at a glance: the name, the three facts and the catch line stay in view; the field note
    // and every section below sit in ONE closed <details> ("Field notes") — one tap away.
    body.innerHTML =
      `<div class="card-name">${def.displayName}</div>` +
      `<div class="card-facts">` +
      `<span>Diet: ${BAIT_DISPLAY[def.bait].label}</span>` +
      `<span>Habitat: ${BIOMES[def.biome].displayName}</span>` +
      `<span>${def.biome === 'cave' ? CAVE_ACTIVITY_LABEL : ACTIVITY_LABEL[def.activityWindow]}</span>` +
      `</div>` +
      `<div class="card-meta">Caught ×${rec.catchCount} · first ${date}</div>` +
      `<details class="card-more"><summary>${PANEL_LABELS.cardMore}</summary>` +
      `<div class="card-fieldnote">${info.fieldNote}</div>` +
      `<div class="card-section"><span class="card-label">Behavior</span>${info.behaviour}</div>` +
      `<div class="card-section card-funfact"><span class="card-label">Did you know</span>${def.profile}</div>` +
      // §4.3 census reframe — the label is a field-note observation ("In the wild"), not a system
      // field ("Status"). The honest sentence (info.status) is UNTOUCHED — only the frame shifts.
      `<div class="card-section card-status"><span class="card-label">${PANEL_LABELS.statusLabel}</span>${info.status}</div>` +
      // §4.6 D1b — the honest phenology TEACHING note (only the genuinely-migratory tagged species).
      // The abundance shifts by season but the species is never gone (the spine: "scarce, not missable").
      (def.seasonTag
        ? `<div class="card-section card-seasons"><span class="card-label">Through the year</span>${SEASONAL_NOTE[def.seasonTag]}</div>`
        : '') +
      // §4.1.4 R0b: the research-knowledge LAYER — a deeper note revealed once this
      // species' research project is complete (purely additive; gated on the unlock).
      (info.researchNote && unlockedResearchLayers(journal).has(id)
        ? `<div class="card-section card-research"><span class="card-label">Research notes</span>${info.researchNote}</div>`
        : '') +
      `</details>`;
    const more = body.querySelector('details.card-more') as HTMLDetailsElement;
    // A card the player opened stays open when a catch rebuilds the grid (nothing is saved).
    more.open = openCards.has(id);
    more.addEventListener('toggle', () => {
      if (more.open) openCards.add(id);
      else openCards.delete(id);
    });
    card.appendChild(body);
    return card;
  }

  /** A dimmed, nameless slot for an undiscovered species (the pull). In an unlocked land it adds ONE
   *  true clue (its hour or its diet); in a locked land it stays the plain shape. Never the name. */
  private static silhouette(id: string, unlocked: boolean): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'journal-card journal-silhouette';
    // §4.3 census reframe — "Not yet recorded" keeps the record vocabulary (was "Not yet found").
    card.innerHTML =
      `<div class="silhouette-shape"></div>` +
      `<div class="card-body"><div class="card-name">???</div>` +
      (unlocked ? `<div class="card-facts"><span>${missingClue(id)}</span></div>` : '') +
      `<div class="card-meta">${PANEL_LABELS.notYetRecorded}</div></div>`;
    return card;
  }
}

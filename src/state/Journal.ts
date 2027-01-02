/**
 * The Field Journal — the player's persistent cross-session store, and the
 * OleyArcade fleet's first real localStorage collection. Static, client-side: no
 * backend, no accounts, no network. It lives at the boundary (main), NOT in the
 * per-run GameState.
 *
 * SAFETY (load-bearing — and now the first time the fleet MIGRATES real data):
 *  - Every localStorage access is wrapped in try/catch. A failed read/write is a
 *    no-op that degrades to an in-memory store — it NEVER escapes as an exception
 *    (Safari Private Mode throws on setItem).
 *  - Corrupt / unparseable JSON falls back to a fresh store.
 *  - The schema is VERSIONED; load routes through `migrate`, which UPGRADES old
 *    stores step by step (v1 -> v2 -> v3 -> v4 -> v5 -> v6 -> v7) rather than resetting them.
 *    An old player keeps every caught species and gains new fields at safe defaults.
 *  - Tabs share one journal. When another tab saves, we join its lasting progress
 *    with ours and use its credits, bait and equipped net.
 *  - Once a save succeeds and the journal holds an animal, we ask the browser once per page
 *    for lasting storage (navigator.storage.persist()), so a full device does not delete it.
 *    If it is granted already we do not ask. Failures are ignored; nothing is shown.
 *
 * SCHEMA v7: species dex + missions progress + rank points + mission-granted
 * biome unlocks + durable bait counts + `won` flag + `credits` balance (§12) +
 * owned/active catch nets (Nets & Gear slice A) + research-project state (§4.1.4 — the
 * Research Spine). Only CAUGHT species get a species entry (absence === not found).
 */

import { BAIT, BAIT_ORDER, startingBaitCount, STARTER_TOOL, TOOL_ORDER, TOOLS, type BaitId, type BiomeId, type ToolId } from '../utils/constants';

const STORAGE_KEY = 'wild-trails:journal';
let lastJournalText: string | null = null;
let askedForLastingStorage = false;

/** Current persisted schema version. Bump + add a `migrate` step when the shape
 *  changes incompatibly, so old stores upgrade rather than reset. */
export const JOURNAL_SCHEMA_VERSION = 7;

/** Per-species dex record. An entry exists IFF the species has been caught. */
export interface SpeciesRecord {
  /** Always true (an entry only exists once caught) — explicit for the schema. */
  caught: true;
  /** How many times this species has been caught. */
  catchCount: number;
  /** When it was FIRST caught (epoch ms). Never changes after the first catch. */
  firstCaughtAt: number;
}

/** Per-mission progress. An entry appears the first time a mission progresses. */
export interface MissionProgress {
  /** Catches counted toward the requirement so far. */
  progress: number;
  /** Requirement met — reward already fired (so it never fires twice). */
  completed: boolean;
}

export interface Journal {
  /** Persisted schema version. */
  schemaVersion: number;
  /** Per-species dex, keyed by species id. Only caught species appear. */
  species: Record<string, SpeciesRecord>;
  /** Per-mission progress, keyed by mission id. */
  missions: Record<string, MissionProgress>;
  /** Field-Researcher rank points earned (from missions). */
  rankPoints: number;
  /** Biome ids unlocked via missions (beyond the always-open Meadow). */
  unlockedBiomes: string[];
  /** Durable bait counts per type — the one bit of session state persisted (v3).
   *  The active deployment / selection / timer are transient (recomputed fresh). */
  bait: Record<BaitId, number>;
  /** Has the "Field Guide Complete" win been celebrated (v4)? Set once when the
   *  win condition is first met, so the celebration fires ONCE; play continues
   *  freely afterward and this persists (no reset post-win, §14). */
  won: boolean;
  /** Spendable economy currency (v5, §12) — earned from catches + research
   *  milestones. SEPARATE from rankPoints (rank = knowledge/progression; credits =
   *  the spendable economy). Never negative. Nothing to spend on until §12 slice 1b. */
  credits: number;
  /** Durable catch nets the player OWNS (v6, Nets & Gear slice A). The starter Hand
   *  Net is always owned; biome nets are bought in the shop (a later slice). */
  ownedTools: ToolId[];
  /** The equipped net — must always be one of `ownedTools` (sanitized on load). */
  activeTool: ToolId;
  /** Research-project state (v7, §4.1.4 — the Research Spine), keyed by project id. A
   *  project appears the first time it's STARTED. Research is opt-in (a returning player
   *  has none); advancement is by in-game ACTIVITY, never wall-clock. */
  research: Record<string, ResearchState>;
}

/** Per-project research progress. An entry appears when the project is STARTED. */
export interface ResearchState {
  /** Started (the start cost was paid). */
  started: boolean;
  /** Catch-activity counted toward the requirement so far. */
  progress: number;
  /** Completed — the reward fired (so it never fires twice). */
  completed: boolean;
}

/** Fresh-game bait counts: the 3 original diets stocked (startingCount); a research-gated
 *  bait (fish, §4.1.5) starts at 0 — you don't begin with bait you can't use until you've
 *  studied it. */
function defaultBait(): Record<BaitId, number> {
  const counts = {} as Record<BaitId, number>;
  for (const id of BAIT_ORDER) counts[id] = startingBaitCount(id);
  return counts;
}

/** A fresh, empty journal (nothing found, no progression, full bait). */
export function createJournal(): Journal {
  return {
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    species: {},
    missions: {},
    rankPoints: 0,
    unlockedBiomes: [],
    bait: defaultBait(),
    won: false,
    credits: 0,
    ownedTools: [STARTER_TOOL],
    activeTool: STARTER_TOOL,
    research: {},
  };
}

// ---------------------------------------------------------------------------
// Pure species record + query API (no DOM — fully Node-testable)
// ---------------------------------------------------------------------------

/**
 * Record a successful catch. The FIRST catch of a species creates its entry
 * (catchCount = 1, firstCaughtAt = now); subsequent catches increment catchCount
 * and LEAVE firstCaughtAt unchanged (re-stamping the date is the classic bug).
 * `nowMs` is passed in so the pure layer never reads the clock.
 */
export function recordCatch(journal: Journal, speciesId: string, nowMs: number): void {
  const entry = journal.species[speciesId];
  if (entry) {
    entry.catchCount += 1;
  } else {
    journal.species[speciesId] = { caught: true, catchCount: 1, firstCaughtAt: nowMs };
  }
}

/** Has this species been found (caught at least once)? Drives the silhouette. */
export function isFound(journal: Journal, speciesId: string): boolean {
  return journal.species[speciesId] !== undefined;
}

/** Number of species found (caught) — the "X of N found" header count. */
export function foundCount(journal: Journal): number {
  return Object.keys(journal.species).length;
}

/** Is a biome unlocked in the persistent store (a mission granted it)? World
 *  applies these at boot; missions add to them mid-session. */
export function isBiomeUnlockedInJournal(journal: Journal, id: BiomeId): boolean {
  return journal.unlockedBiomes.includes(id);
}

/** Sync live bait counts into the journal for persistence (sanitized to the cap).
 *  Called by autosave before a write so the durable counts are current. */
export function setBaitCounts(journal: Journal, counts: Record<BaitId, number>): void {
  journal.bait = sanitizeBait(counts);
}

// ---------------------------------------------------------------------------
// Migration + (de)serialization
// ---------------------------------------------------------------------------

function isSpeciesRecord(v: unknown): v is SpeciesRecord {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return r.caught === true && typeof r.catchCount === 'number' && typeof r.firstCaughtAt === 'number';
}

function isMissionProgress(v: unknown): v is MissionProgress {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.progress === 'number' && typeof r.completed === 'boolean';
}

function sanitizeSpecies(raw: unknown): Record<string, SpeciesRecord> {
  const out: Record<string, SpeciesRecord> = {};
  if (typeof raw === 'object' && raw !== null) {
    for (const [id, rec] of Object.entries(raw as Record<string, unknown>)) {
      if (isSpeciesRecord(rec)) out[id] = rec;
    }
  }
  return out;
}

function sanitizeMissions(raw: unknown): Record<string, MissionProgress> {
  const out: Record<string, MissionProgress> = {};
  if (typeof raw === 'object' && raw !== null) {
    for (const [id, rec] of Object.entries(raw as Record<string, unknown>)) {
      if (isMissionProgress(rec)) out[id] = rec;
    }
  }
  return out;
}

function sanitizeUnlocked(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === 'string');
}

/**
 * Per-type bait counts, sanitized: a missing key / negative / non-finite value
 * falls back to startingCount (a v2 upgrade or a corrupt count is never punished);
 * valid counts are clamped to [0, maxCount] (no hoarding past the cap via a hand-
 * edited store). Always returns a full set for every BAIT_ORDER type.
 */
function sanitizeBait(raw: unknown): Record<BaitId, number> {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const out = {} as Record<BaitId, number>;
  for (const id of BAIT_ORDER) {
    const v = obj[id];
    out[id] = typeof v === 'number' && Number.isFinite(v) && v >= 0
      ? Math.min(v, BAIT.maxCount)
      : startingBaitCount(id); // a v7 save without the fish key -> fish defaults to 0 (no bump)
  }
  return out;
}

/**
 * Upgrade a v1 store to v2: keep ALL caught species, add empty mission/rank/
 * unlock state. This is the load-bearing step — a v1 player must lose nothing.
 */
function up_1to2(v1: Record<string, unknown>): Record<string, unknown> {
  return {
    schemaVersion: 2,
    species: v1.species ?? {},
    missions: {},
    rankPoints: 0,
    unlockedBiomes: [],
  };
}

/**
 * Upgrade a v2 store to v3: keep species/missions/rank/unlocks verbatim, add
 * DURABLE bait at the safe default (full counts) — a returning v2 player isn't
 * punished for the upgrade. Spreads the rest so nothing is dropped.
 */
function up_2to3(v2: Record<string, unknown>): Record<string, unknown> {
  return {
    ...v2,
    schemaVersion: 3,
    bait: defaultBait(),
  };
}

/** Upgrade a v3 store to v4: keep everything, add the win flag at `false` (an
 *  existing player hasn't been shown the completion celebration — it fires when
 *  they next meet the condition, exactly once). */
function up_3to4(v3: Record<string, unknown>): Record<string, unknown> {
  return {
    ...v3,
    schemaVersion: 4,
    won: false,
  };
}

/** Upgrade a v4 store to v5 (§12): keep everything, add the credits balance at 0
 *  (an existing player starts the economy with nothing — earned through play). */
function up_4to5(v4: Record<string, unknown>): Record<string, unknown> {
  return {
    ...v4,
    schemaVersion: 5,
    credits: 0,
  };
}

/** Upgrade a v5 store to v6 (Nets & Gear slice A): keep everything, grant exactly the
 *  starter Hand Net (owned + equipped) — a returning player loses nothing and starts
 *  with precisely today's single net. */
function up_5to6(v5: Record<string, unknown>): Record<string, unknown> {
  return {
    ...v5,
    schemaVersion: 6,
    ownedTools: [STARTER_TOOL],
    activeTool: STARTER_TOOL,
  };
}

/** Upgrade a v6 store to v7 (§4.1.4 Research Spine): keep everything, add an EMPTY
 *  research map (research is opt-in — a returning player has started nothing). */
function up_6to7(v6: Record<string, unknown>): Record<string, unknown> {
  return {
    ...v6,
    schemaVersion: 7,
    research: {},
  };
}

function isResearchState(v: unknown): v is ResearchState {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.started === 'boolean' && typeof r.progress === 'number' && typeof r.completed === 'boolean';
}

/** Sanitize the persisted research map: keep only well-formed entries, clamp progress ≥ 0. */
function sanitizeResearch(raw: unknown): Record<string, ResearchState> {
  const out: Record<string, ResearchState> = {};
  if (typeof raw === 'object' && raw !== null) {
    for (const [id, rec] of Object.entries(raw as Record<string, unknown>)) {
      if (isResearchState(rec)) out[id] = { started: rec.started, progress: Math.max(0, Math.floor(rec.progress)), completed: rec.completed };
    }
  }
  return out;
}

/** Sanitize the persisted net inventory: drop unknown ids, ALWAYS own the starter,
 *  return owned in canonical order, and clamp the active net to an owned one. */
function sanitizeTools(ownedRaw: unknown, activeRaw: unknown): { ownedTools: ToolId[]; activeTool: ToolId } {
  const owned = new Set<ToolId>([STARTER_TOOL]); // the starter is always owned
  if (Array.isArray(ownedRaw)) {
    for (const id of ownedRaw) if (typeof id === 'string' && id in TOOLS) owned.add(id as ToolId);
  }
  const ownedTools = TOOL_ORDER.filter((id) => owned.has(id));
  const activeTool: ToolId =
    typeof activeRaw === 'string' && owned.has(activeRaw as ToolId) ? (activeRaw as ToolId) : STARTER_TOOL;
  return { ownedTools, activeTool };
}

/**
 * The migration HOOK: turn an arbitrary parsed payload into a valid current-
 * schema Journal. Old versions upgrade STEP BY STEP (v1 -> v2) BEFORE the version
 * reject, so existing data is preserved; anything still off-version (or garbage)
 * resets to a fresh store. Never throws.
 */
export function migrate(parsed: unknown): Journal {
  if (typeof parsed !== 'object' || parsed === null) return createJournal();
  let obj = parsed as Record<string, unknown>;

  // Upgrade chain — each step bumps the version and fills new fields, so an old
  // store flows all the way up (v1 -> v2 -> v3 -> v4 -> v5 -> v6 -> v7).
  if (obj.schemaVersion === 1) obj = up_1to2(obj);
  if (obj.schemaVersion === 2) obj = up_2to3(obj);
  if (obj.schemaVersion === 3) obj = up_3to4(obj);
  if (obj.schemaVersion === 4) obj = up_4to5(obj);
  if (obj.schemaVersion === 5) obj = up_5to6(obj);
  if (obj.schemaVersion === 6) obj = up_6to7(obj);

  if (obj.schemaVersion !== JOURNAL_SCHEMA_VERSION) return createJournal();

  const rankPoints =
    typeof obj.rankPoints === 'number' && obj.rankPoints >= 0 ? obj.rankPoints : 0;
  const credits = typeof obj.credits === 'number' && obj.credits >= 0 ? Math.floor(obj.credits) : 0;
  const { ownedTools, activeTool } = sanitizeTools(obj.ownedTools, obj.activeTool);
  return {
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    species: sanitizeSpecies(obj.species),
    missions: sanitizeMissions(obj.missions),
    rankPoints,
    unlockedBiomes: sanitizeUnlocked(obj.unlockedBiomes),
    bait: sanitizeBait(obj.bait),
    won: obj.won === true,
    credits,
    ownedTools,
    activeTool,
    research: sanitizeResearch(obj.research),
  };
}

/**
 * Load the journal from localStorage, degrading SAFELY to a fresh store on ANY
 * failure (private mode, quota, corrupt JSON, off-version). Never throws.
 */
export function loadJournal(): Journal {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    lastJournalText = raw;
    if (!raw) return createJournal();
    return migrate(JSON.parse(raw));
  } catch {
    return createJournal();
  }
}

/** Join another tab's saved progress into the live journal without writing to storage. */
export function takeOtherTabsJournal(journal: Journal): boolean {
  let raw: string;
  let other: Journal;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === null || stored === lastJournalText) return false;
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== 'object' || parsed === null) return false;
    const version = (parsed as Record<string, unknown>).schemaVersion;
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > JOURNAL_SCHEMA_VERSION) {
      return false;
    }
    raw = stored;
    other = migrate(parsed);
  } catch {
    // An inaccessible store or corrupt payload leaves the live journal intact.
    return false;
  }

  for (const [id, record] of Object.entries(other.species)) {
    const current = Object.hasOwn(journal.species, id) ? journal.species[id] : undefined;
    journal.species[id] = current
      ? {
          caught: true,
          catchCount: Math.max(current.catchCount, record.catchCount),
          firstCaughtAt: Math.min(current.firstCaughtAt, record.firstCaughtAt),
        }
      : record;
  }
  for (const [id, record] of Object.entries(other.missions)) {
    const current = Object.hasOwn(journal.missions, id) ? journal.missions[id] : undefined;
    journal.missions[id] = current
      ? { progress: Math.max(current.progress, record.progress), completed: current.completed || record.completed }
      : record;
  }
  for (const [id, record] of Object.entries(other.research)) {
    const current = Object.hasOwn(journal.research, id) ? journal.research[id] : undefined;
    journal.research[id] = current
      ? {
          started: current.started || record.started,
          progress: Math.max(current.progress, record.progress),
          completed: current.completed || record.completed,
        }
      : record;
  }
  journal.unlockedBiomes = [...new Set([...journal.unlockedBiomes, ...other.unlockedBiomes])];
  journal.ownedTools = TOOL_ORDER.filter((id) => journal.ownedTools.includes(id) || other.ownedTools.includes(id));
  journal.rankPoints = Math.max(journal.rankPoints, other.rankPoints);
  journal.won ||= other.won;
  journal.credits = other.credits;
  journal.bait = other.bait;
  journal.activeTool = other.activeTool;
  lastJournalText = raw;
  return true;
}

/** True when the stored text is a journal that a NEWER build wrote. Text that does not parse is not one. */
function isFromNewerBuild(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== 'object' || stored === null) return false;
    const version = (stored as Record<string, unknown>).schemaVersion;
    return typeof version === 'number' && version > JOURNAL_SCHEMA_VERSION;
  } catch {
    return false;
  }
}

/** A throwaway key the storage check writes and removes; the journal key is never written by the check. */
const PROBE_KEY = 'wild-trails:probe';

/** What the storage-like object (the `getItem` / `setItem` / `removeItem` trio) can do for the journal. */
export type JournalStorageState = 'ok' | 'blocked' | 'newer';

/**
 * Can this page keep the journal? Reads the journal key, then writes and removes a separate probe key.
 * Any throw (storage blocked, quota full) is 'blocked'; stored text from a newer build is 'newer'; else 'ok'.
 * Never throws, never writes the journal key, and removes its probe key.
 */
export function journalStorageState(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): JournalStorageState {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    storage.setItem(PROBE_KEY, '1');
    storage.removeItem(PROBE_KEY);
    return isFromNewerBuild(raw) ? 'newer' : 'ok';
  } catch {
    // A blocked or full store throws on the probe write (or even the read): the journal cannot be kept.
    return 'blocked';
  }
}

/**
 * Persist the journal. A private-mode / quota failure is swallowed (a no-op) so
 * the game keeps running with the in-memory journal — a failed save must NEVER
 * crash the game.
 *
 * It also SKIPS the write when the stored journal comes from a newer build. After a rollback, or in a tab that still
 * runs the old build, this build can't read that journal and plays on with an empty one in memory. Writing that one
 * would erase everything the player has found.
 */
export function saveJournal(journal: Journal): void {
  try {
    if (isFromNewerBuild(localStorage.getItem(STORAGE_KEY))) return;
    const raw = JSON.stringify(journal);
    localStorage.setItem(STORAGE_KEY, raw);
    lastJournalText = raw;
    if (foundCount(journal) > 0) askForLastingStorage();
  } catch {
    // Private-mode / quota failure: keep running with the in-memory journal.
  }
}

/** Asks the browser once per page to keep the site's data. Nothing waits for it and no error escapes. */
function askForLastingStorage(): void {
  if (askedForLastingStorage) return;
  askedForLastingStorage = true;
  try {
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
    if (!storage || typeof storage.persist !== 'function') return;
    const ask = async (): Promise<void> => {
      if (typeof storage.persisted === 'function' && (await storage.persisted())) return;
      await storage.persist();
    };
    ask().catch(() => {
      // Refused or unsupported: the journal is saved all the same.
    });
  } catch {
    // A browser that cannot be asked: carry on.
  }
}

/**
 * A dedup-guarded autosaver: writes only when the journal actually CHANGED since
 * the last write, so rapid autosave triggers (bait deploys, tab blur right after a
 * catch) don't thrash localStorage. Returns whether a write happened. The save fn
 * is injected so the dedup is unit-testable without a real store.
 */
export function createAutosaver(save: (j: Journal) => void = saveJournal): (j: Journal) => boolean {
  let lastSnapshot = '';
  return (journal: Journal): boolean => {
    const snapshot = JSON.stringify(journal);
    if (snapshot === lastSnapshot) return false; // unchanged — skip the write
    lastSnapshot = snapshot;
    save(journal);
    return true;
  };
}

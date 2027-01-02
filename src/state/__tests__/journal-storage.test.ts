import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAutosaver,
  createJournal,
  JOURNAL_SCHEMA_VERSION,
  journalStorageState,
  loadJournal,
  recordCatch,
  saveJournal,
  takeOtherTabsJournal,
} from '../Journal';

const JOURNAL_KEY = 'wild-trails:journal';

/** A fake storage backed by a Map; `failWrites` makes every setItem throw (a full or blocked store). */
function fakeStorage(initial: Record<string, string> = {}, failWrites = false) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failWrites) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

describe('journalStorageState', () => {
  it('WILDTRAILS-T17 storage that refuses a write is reported as blocked', () => {
    expect(journalStorageState(fakeStorage({}, true))).toBe('blocked');
    const throwsOnRead = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(journalStorageState(throwsOnRead)).toBe('blocked');
  });

  it('WILDTRAILS-T17 a newer stored journal is reported and left untouched', () => {
    const text = JSON.stringify({ schemaVersion: JOURNAL_SCHEMA_VERSION + 1, found: {} });
    const s = fakeStorage({ 'wild-trails:journal': text });
    expect(journalStorageState(s)).toBe('newer');
    expect(s.data.get('wild-trails:journal')).toBe(text);
    expect([...s.data.keys()]).toEqual(['wild-trails:journal']);
  });

  it('working storage with no journal, or this build\'s journal, is ok and leaves no probe key', () => {
    const empty = fakeStorage();
    expect(journalStorageState(empty)).toBe('ok');
    expect(empty.data.size).toBe(0);
    const current = fakeStorage({ 'wild-trails:journal': JSON.stringify({ schemaVersion: JOURNAL_SCHEMA_VERSION }) });
    expect(journalStorageState(current)).toBe('ok');
    expect([...current.data.keys()]).toEqual(['wild-trails:journal']);
  });
});

describe('cross-tab journal', () => {
  function stubStorage(raw?: string) {
    const storage = fakeStorage(raw === undefined ? {} : { [JOURNAL_KEY]: raw });
    vi.stubGlobal('localStorage', storage);
    return storage;
  }

  afterEach(() => vi.unstubAllGlobals());

  it('WILDTRAILS-T55 a save from an older tab keeps the other tab\'s catches', () => {
    const storage = stubStorage();
    const journal = loadJournal();
    const autosave = createAutosaver();
    recordCatch(journal, 'rabbit', 20);
    recordCatch(journal, 'rabbit', 30);
    autosave(journal);

    const other = createJournal();
    recordCatch(other, 'rabbit', 10);
    recordCatch(other, 'hedgehog', 40);
    const otherRaw = JSON.stringify(other);
    storage.setItem(JOURNAL_KEY, otherRaw);
    recordCatch(journal, 'fieldmouse', 50);

    expect(takeOtherTabsJournal(journal)).toBe(true);
    expect(storage.getItem(JOURNAL_KEY)).toBe(otherRaw);
    expect(takeOtherTabsJournal(journal)).toBe(false);
    expect(autosave(journal)).toBe(true);
    expect(loadJournal().species).toEqual({
      rabbit: { caught: true, catchCount: 2, firstCaughtAt: 10 },
      hedgehog: { caught: true, catchCount: 1, firstCaughtAt: 40 },
      fieldmouse: { caught: true, catchCount: 1, firstCaughtAt: 50 },
    });
  });

  it('WILDTRAILS-T55 missions, studies, lands and nets from both tabs are kept', () => {
    const storage = stubStorage();
    const journal = loadJournal();
    journal.missions = {
      'track-badger': { progress: 1, completed: true },
      'research-mouse-night': { progress: 1, completed: true },
    };
    journal.research = {
      'study-hedgehog': { started: true, progress: 3, completed: true },
      'study-the-uplands': { started: true, progress: 4, completed: true },
    };
    journal.unlockedBiomes = ['woodland', 'highlands'];
    journal.ownedTools = ['net', 'throwing-net'];
    journal.rankPoints = 10;

    const other = createJournal();
    other.missions = {
      'track-badger': { progress: 0, completed: false },
      'research-rabbit-dawn': { progress: 1, completed: true },
    };
    other.research = {
      'study-hedgehog': { started: true, progress: 2, completed: false },
      'study-the-wetland': { started: true, progress: 4, completed: true },
    };
    other.unlockedBiomes = ['woodland', 'wetland'];
    other.ownedTools = ['net', 'dip-net'];
    other.rankPoints = 20;
    other.won = true;
    storage.setItem(JOURNAL_KEY, JSON.stringify(other));

    expect(takeOtherTabsJournal(journal)).toBe(true);
    expect(journal.missions).toEqual({
      'track-badger': { progress: 1, completed: true },
      'research-mouse-night': { progress: 1, completed: true },
      'research-rabbit-dawn': { progress: 1, completed: true },
    });
    expect(journal.research).toEqual({
      'study-hedgehog': { started: true, progress: 3, completed: true },
      'study-the-uplands': { started: true, progress: 4, completed: true },
      'study-the-wetland': { started: true, progress: 4, completed: true },
    });
    expect(journal.unlockedBiomes).toEqual(['woodland', 'highlands', 'wetland']);
    expect(journal.ownedTools).toEqual(['net', 'dip-net', 'throwing-net']);
    expect(journal.rankPoints).toBe(20);
    expect(journal.won).toBe(true);
  });

  it('WILDTRAILS-T55 credits and bait follow the tab that saved last', () => {
    const storage = stubStorage();
    const journal = loadJournal();
    journal.credits = 20;
    journal.bait.seeds = 2;
    journal.bait.greens = 2;
    journal.ownedTools = ['net', 'throwing-net'];
    journal.activeTool = 'throwing-net';
    saveJournal(journal);

    const other = structuredClone(journal);
    other.credits = 10;
    other.bait.seeds = 3;
    other.bait.greens = 1;
    other.activeTool = 'net';
    storage.setItem(JOURNAL_KEY, JSON.stringify(other));

    expect(takeOtherTabsJournal(journal)).toBe(true);
    saveJournal(journal);
    const saved = loadJournal();
    expect(saved.credits).toBe(10);
    expect(saved.bait).toEqual(other.bait);
    expect(saved.activeTool).toBe('net');
  });

  it('WILDTRAILS-T55 a single tab takes nothing over', () => {
    const legacy = { schemaVersion: 1, species: { rabbit: { caught: true, catchCount: 1, firstCaughtAt: 10 } } };
    const raw = JSON.stringify(legacy, null, 2);
    const storage = stubStorage(raw);
    const journal = loadJournal();
    expect(journal.species).toEqual(legacy.species);
    expect(takeOtherTabsJournal(journal)).toBe(false);
    expect(storage.getItem(JOURNAL_KEY)).toBe(raw);

    recordCatch(journal, 'rabbit', 20);
    saveJournal(journal);
    const saved = JSON.stringify(journal);
    recordCatch(journal, 'fieldmouse', 30);
    expect(takeOtherTabsJournal(journal)).toBe(false);
    expect(journal.species.fieldmouse).toBeDefined();
    expect(storage.getItem(JOURNAL_KEY)).toBe(saved);
  });

  it('WILDTRAILS-T55 a newer build\'s journal is left alone', () => {
    const storage = stubStorage();
    const journal = loadJournal();
    recordCatch(journal, 'rabbit', 10);
    const before = structuredClone(journal);
    const newerRaw = JSON.stringify({
      schemaVersion: JOURNAL_SCHEMA_VERSION + 1,
      species: { hedgehog: { caught: true, catchCount: 1, firstCaughtAt: 20 } },
      credits: 40,
    }, null, 2);
    storage.setItem(JOURNAL_KEY, newerRaw);

    expect(takeOtherTabsJournal(journal)).toBe(false);
    expect(journal).toEqual(before);
    saveJournal(journal);
    expect(storage.getItem(JOURNAL_KEY)).toBe(newerRaw);
  });

  it('WILDTRAILS-T55 a refused save does not bring the old journal back', () => {
    const old = createJournal();
    recordCatch(old, 'rabbit', 10);
    const raw = JSON.stringify(old);
    const storage = stubStorage(raw);
    const journal = loadJournal();
    recordCatch(journal, 'hedgehog', 20);
    journal.credits = 10;
    const before = structuredClone(journal);
    const write = vi.spyOn(storage, 'setItem').mockImplementationOnce(() => {
      throw new Error('QuotaExceededError');
    });

    saveJournal(journal);
    expect(write).toHaveBeenCalledWith(JOURNAL_KEY, JSON.stringify(before));
    expect(takeOtherTabsJournal(journal)).toBe(false);
    expect(journal).toEqual(before);
    expect(storage.getItem(JOURNAL_KEY)).toBe(raw);
  });
});

describe('asking the browser for lasting storage', () => {
  /** Loads the module afresh, because "asked once" lasts for the page. */
  async function freshModule(storage: unknown, failWrites = false) {
    vi.resetModules();
    vi.stubGlobal('localStorage', fakeStorage({}, failWrites));
    vi.stubGlobal('navigator', storage === undefined ? {} : { storage });
    return import('../Journal');
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));
  function spy(persisted: boolean) {
    return { persisted: vi.fn(async () => persisted), persist: vi.fn(async () => true) };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('WILDTRAILS-T57 the first animal in the journal asks the browser to keep it', async () => {
    const s = spy(false);
    const m = await freshModule(s);
    const j = m.createJournal();
    m.recordCatch(j, 'rabbit', 1);
    m.saveJournal(j);
    await flush();
    expect(s.persist).toHaveBeenCalledTimes(1);
  });

  it('WILDTRAILS-T57 the browser is asked once per page', async () => {
    const s = spy(false);
    const m = await freshModule(s);
    const j = m.createJournal();
    m.recordCatch(j, 'rabbit', 1);
    for (let i = 0; i < 10; i++) m.saveJournal(j);
    await flush();
    expect(s.persisted).toHaveBeenCalledTimes(1);
    expect(s.persist).toHaveBeenCalledTimes(1);
  });

  it('WILDTRAILS-T57 storage that is lasting already is not asked for again', async () => {
    const s = spy(true);
    const m = await freshModule(s);
    const j = m.createJournal();
    m.recordCatch(j, 'rabbit', 1);
    m.saveJournal(j);
    await flush();
    expect(s.persisted).toHaveBeenCalledTimes(1);
    expect(s.persist).not.toHaveBeenCalled();
  });

  it('WILDTRAILS-T57 an empty journal asks for nothing', async () => {
    const s = spy(false);
    const m = await freshModule(s);
    m.saveJournal(m.createJournal());
    await flush();
    expect(s.persisted).not.toHaveBeenCalled();
    expect(s.persist).not.toHaveBeenCalled();
  });

  it('WILDTRAILS-T57 a browser that cannot be asked still saves the journal', async () => {
    const rejecting = {
      persisted: vi.fn(async () => {
        throw new Error('no');
      }),
      persist: vi.fn(async () => {
        throw new Error('no');
      }),
    };
    for (const nav of [undefined, rejecting]) {
      const m = await freshModule(nav);
      const j = m.createJournal();
      m.recordCatch(j, 'rabbit', 1);
      expect(() => m.saveJournal(j)).not.toThrow();
      await flush();
      expect(localStorage.getItem(JOURNAL_KEY)).toBe(JSON.stringify(j));
    }
  });

  it('WILDTRAILS-T57 a refused save asks for nothing', async () => {
    const s = spy(false);
    const m = await freshModule(s, true);
    const j = m.createJournal();
    m.recordCatch(j, 'rabbit', 1);
    expect(() => m.saveJournal(j)).not.toThrow();
    await flush();
    expect(s.persisted).not.toHaveBeenCalled();
    expect(s.persist).not.toHaveBeenCalled();
  });
});

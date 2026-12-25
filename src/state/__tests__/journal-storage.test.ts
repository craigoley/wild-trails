import { describe, expect, it } from 'vitest';
import { JOURNAL_SCHEMA_VERSION, journalStorageState } from '../Journal';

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

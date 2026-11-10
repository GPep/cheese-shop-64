// Local top-10 table (no DOM). Persistence goes through any object with getItem/setItem, so tests can use a fake.
import { stripAccents } from './text.js';

export const MAX_ENTRIES = 10;
export const MAX_NAME = 10;
export const DEFAULT_NAME = 'ANON';

/** Keeps only characters the bitmap font can draw, collapses spaces and caps the length. */
export function sanitiseName(raw, max = MAX_NAME) {
  const cleaned = stripAccents(String(raw ?? ''))
    .replace(/[^A-Za-z0-9 .,'!?&+\-_#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, max).trim();
}

function toCount(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Builds a clean entry, or null when it can never be a high score (no points). */
export function makeEntry({ name, score, rounds = 0, named = 0 }) {
  const points = toCount(score);
  if (points <= 0) return null;
  return { name: sanitiseName(name) || DEFAULT_NAME, score: points, rounds: toCount(rounds), named: toCount(named) };
}

/** Higher score first, then more rounds, then more cheeses. Equal entries keep their existing order. */
export function compareEntries(a, b) {
  return b.score - a.score || b.rounds - a.rounds || b.named - a.named;
}

/** Validates data read from storage: drops junk, sorts and trims to `max`. */
export function normaliseTable(raw, max = MAX_ENTRIES) {
  if (!Array.isArray(raw)) return [];
  const entries = raw
    .filter((e) => e && typeof e === 'object')
    .map((e) => makeEntry(e))
    .filter(Boolean);
  // Array.prototype.sort is stable, so stored order breaks any remaining ties.
  return entries.sort(compareEntries).slice(0, max);
}

/** 1-based rank the entry would take (it ranks below existing equals), or null if it would not make the table. */
export function rankFor(table, entry, max = MAX_ENTRIES) {
  const candidate = makeEntry({ name: DEFAULT_NAME, ...entry });
  if (!candidate) return null;
  const rank = table.filter((e) => compareEntries(e, candidate) <= 0).length + 1;
  return rank <= max ? rank : null;
}

/** Returns the new table and the rank the entry took (null if it did not qualify). Does not mutate the input. */
export function insertEntry(table, entry, max = MAX_ENTRIES) {
  const candidate = makeEntry(entry);
  const rank = candidate ? rankFor(table, candidate, max) : null;
  if (rank === null) return { table: table.slice(0, max), rank: null };
  const next = [...table];
  next.splice(rank - 1, 0, candidate);
  return { table: next.slice(0, max), rank };
}

export class HighScoreStore {
  /**
   * @param storage object with getItem/setItem (e.g. localStorage), or null when unavailable
   * @param key storage key for this shop's table
   */
  constructor(storage, { key, nameKey = `${key}.name`, max = MAX_ENTRIES } = {}) {
    this.storage = storage ?? null;
    this.key = key;
    this.nameKey = nameKey;
    this.max = max;
    this.table = this.#readTable();
    this.name = this.#read(this.nameKey) ?? '';
  }

  #read(key) {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  #write(key, value) {
    try {
      this.storage?.setItem(key, value);
    } catch {
      /* storage can be full or blocked; the table still works for this session */
    }
  }

  #readTable() {
    const text = this.#read(this.key);
    if (!text) return [];
    try {
      return normaliseTable(JSON.parse(text), this.max);
    } catch {
      return [];
    }
  }

  entries() {
    return this.table.map((e) => ({ ...e }));
  }

  /** Highest score on the table, or 0. */
  best() {
    return this.table[0]?.score ?? 0;
  }

  /** Name used last time, to prefill the next entry. */
  lastName() {
    return sanitiseName(this.name);
  }

  rankFor(entry) {
    return rankFor(this.table, entry, this.max);
  }

  /** Adds the entry if it qualifies. Returns its 1-based rank or null. */
  add(entry) {
    const { table, rank } = insertEntry(this.table, entry, this.max);
    if (rank === null) return null;
    this.table = table;
    this.#write(this.key, JSON.stringify(this.table));
    this.name = this.table[rank - 1].name;
    this.#write(this.nameKey, this.name);
    return rank;
  }
}

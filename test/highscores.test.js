import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NAME,
  HighScoreStore,
  MAX_ENTRIES,
  MAX_NAME,
  insertEntry,
  makeEntry,
  normaliseTable,
  rankFor,
  sanitiseName,
} from '../src/core/highscores.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

const entry = (score, extra = {}) => ({ name: `P${score}`, score, rounds: 1, named: 5, ...extra });

describe('sanitiseName', () => {
  test('keeps drawable characters, strips the rest and trims', () => {
    assert.equal(sanitiseName('  Ada <b>  '), 'Ada b');
    assert.equal(sanitiseName('Zoë'), 'Zoe');
    assert.equal(sanitiseName('a    b'), 'a b');
  });

  test('limits the length without leaving a trailing space', () => {
    assert.equal(sanitiseName('x'.repeat(40)).length, MAX_NAME);
    assert.equal(sanitiseName('abcdefghi jk'), 'abcdefghi');
  });

  test('handles junk input', () => {
    assert.equal(sanitiseName(null), '');
    assert.equal(sanitiseName(undefined), '');
    assert.equal(sanitiseName(42), '42');
    assert.equal(sanitiseName('\u{1F9C0}\u{1F9C0}'), '');
  });
});

describe('makeEntry', () => {
  test('rejects entries with no points', () => {
    assert.equal(makeEntry({ name: 'A', score: 0 }), null);
    assert.equal(makeEntry({ name: 'A', score: -5 }), null);
    assert.equal(makeEntry({ name: 'A', score: 'lots' }), null);
  });

  test('falls back to a default name and coerces numbers', () => {
    assert.deepEqual(makeEntry({ name: '   ', score: '450.9', rounds: 2, named: undefined }), {
      name: DEFAULT_NAME,
      score: 450,
      rounds: 2,
      named: 0,
    });
  });
});

describe('ranking and insertion', () => {
  test('orders by score, highest first', () => {
    let table = [];
    for (const s of [300, 900, 100, 500]) table = insertEntry(table, entry(s)).table;
    assert.deepEqual(table.map((e) => e.score), [900, 500, 300, 100]);
  });

  test('reports the rank taken', () => {
    let table = [];
    const put = (score) => {
      const result = insertEntry(table, entry(score));
      table = result.table;
      return result.rank;
    };
    assert.equal(put(500), 1);
    assert.equal(put(900), 1);
    assert.equal(put(700), 2);
    assert.equal(put(100), 4);
  });

  test('ties go to more rounds, then to whoever got there first', () => {
    let table = insertEntry([], entry(400, { name: 'FIRST', rounds: 1 })).table;
    table = insertEntry(table, entry(400, { name: 'SECOND', rounds: 1 })).table;
    assert.deepEqual(table.map((e) => e.name), ['FIRST', 'SECOND']);
    table = insertEntry(table, entry(400, { name: 'DEEPER', rounds: 3 })).table;
    assert.deepEqual(table.map((e) => e.name), ['DEEPER', 'FIRST', 'SECOND']);
  });

  test('keeps only the top ten and drops the lowest', () => {
    let table = [];
    for (let i = 1; i <= 12; i += 1) table = insertEntry(table, entry(i * 100)).table;
    assert.equal(table.length, MAX_ENTRIES);
    assert.equal(table[0].score, 1200);
    assert.equal(table.at(-1).score, 300);
  });

  test('a full table rejects a score that does not beat the last place', () => {
    let table = [];
    for (let i = 1; i <= MAX_ENTRIES; i += 1) table = insertEntry(table, entry(i * 100)).table;
    assert.equal(rankFor(table, { score: 100 }), null);
    assert.equal(rankFor(table, { score: 50 }), null);
    assert.equal(rankFor(table, { score: 101 }), MAX_ENTRIES);
    const result = insertEntry(table, entry(50));
    assert.equal(result.rank, null);
    assert.deepEqual(result.table, table);
  });

  test('a tie with the last place on a full table does not displace it', () => {
    let table = [];
    for (let i = 1; i <= MAX_ENTRIES; i += 1) table = insertEntry(table, entry(i * 100, { name: `N${i}` })).table;
    const result = insertEntry(table, entry(100, { name: 'LATE' }));
    assert.equal(result.rank, null);
    assert.ok(result.table.every((e) => e.name !== 'LATE'));
  });

  test('zero scores never qualify, even on an empty table', () => {
    assert.equal(rankFor([], { score: 0 }), null);
    assert.equal(insertEntry([], entry(0)).rank, null);
  });

  test('does not mutate the table it is given', () => {
    const table = Object.freeze([Object.freeze(entry(500))]);
    const result = insertEntry(table, entry(900));
    assert.equal(table.length, 1);
    assert.equal(result.table.length, 2);
  });
});

describe('normaliseTable', () => {
  test('tolerates garbage and re-sorts', () => {
    assert.deepEqual(normaliseTable('nope'), []);
    assert.deepEqual(normaliseTable(null), []);
    const table = normaliseTable([null, 7, { score: 'x' }, entry(100), { name: '<<>>', score: 500 }, entry(300)]);
    assert.deepEqual(table.map((e) => e.score), [500, 300, 100]);
    assert.equal(table[0].name, DEFAULT_NAME);
  });

  test('trims an over-long stored table', () => {
    const raw = Array.from({ length: 25 }, (_, i) => entry(i + 1));
    assert.equal(normaliseTable(raw).length, MAX_ENTRIES);
  });
});

describe('HighScoreStore', () => {
  const KEY = 'test.scores';

  test('starts empty with best 0', () => {
    const store = new HighScoreStore(fakeStorage(), { key: KEY });
    assert.deepEqual(store.entries(), []);
    assert.equal(store.best(), 0);
    assert.equal(store.lastName(), '');
  });

  test('persists entries and the last name across instances', () => {
    const storage = fakeStorage();
    const a = new HighScoreStore(storage, { key: KEY });
    assert.equal(a.add({ name: 'Gromit', score: 700, rounds: 2, named: 12 }), 1);
    assert.equal(a.add({ name: 'Wensley', score: 300, rounds: 1, named: 5 }), 2);

    const b = new HighScoreStore(storage, { key: KEY });
    assert.deepEqual(b.entries().map((e) => e.name), ['Gromit', 'Wensley']);
    assert.equal(b.best(), 700);
    assert.equal(b.lastName(), 'Wensley');
  });

  test('keeps separate tables per key', () => {
    const storage = fakeStorage();
    new HighScoreStore(storage, { key: 'shop.a' }).add(entry(900));
    assert.equal(new HighScoreStore(storage, { key: 'shop.b' }).best(), 0);
    assert.equal(new HighScoreStore(storage, { key: 'shop.a' }).best(), 900);
  });

  test('rankFor previews the rank without saving', () => {
    const store = new HighScoreStore(fakeStorage(), { key: KEY });
    store.add(entry(500));
    assert.equal(store.rankFor({ score: 800 }), 1);
    assert.equal(store.rankFor({ score: 100 }), 2);
    assert.equal(store.rankFor({ score: 0 }), null);
    assert.equal(store.entries().length, 1);
  });

  test('add returns null and saves nothing for a non-qualifying score', () => {
    const storage = fakeStorage();
    const store = new HighScoreStore(storage, { key: KEY });
    assert.equal(store.add({ name: 'Nobody', score: 0 }), null);
    assert.equal(storage.data.has(KEY), false);
  });

  test('recovers from corrupted stored data', () => {
    for (const bad of ['{oops', '"text"', '{"a":1}', 'null']) {
      const store = new HighScoreStore(fakeStorage({ [KEY]: bad }), { key: KEY });
      assert.deepEqual(store.entries(), []);
      assert.equal(store.add(entry(100)), 1);
    }
  });

  test('re-sanitises tampered stored entries', () => {
    const raw = JSON.stringify([{ name: '<script>alert(1)</script>', score: 123456, rounds: 3, named: 20 }]);
    const [first] = new HighScoreStore(fakeStorage({ [KEY]: raw }), { key: KEY }).entries();
    assert.ok(!/[<>/()]/.test(first.name));
    assert.ok(first.name.length <= MAX_NAME);
  });

  test('works in memory when storage is missing or throws', () => {
    const throwing = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    for (const storage of [null, undefined, throwing]) {
      const store = new HighScoreStore(storage, { key: KEY });
      assert.equal(store.add(entry(250)), 1);
      assert.equal(store.best(), 250);
    }
  });

  test('entries() returns copies', () => {
    const store = new HighScoreStore(fakeStorage(), { key: KEY });
    store.add(entry(250));
    store.entries()[0].score = 9999;
    assert.equal(store.best(), 250);
  });
});

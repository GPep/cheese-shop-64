import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_MAX_NAME, BOARD_MAX_ROWS, pickBoard } from '../src/core/board.js';
import { makeItems, seeded } from './fixtures.js';

const items = makeItems();
const board = (extra = {}) => ({
  title: 'FRESH IN:',
  count: 4,
  ids: ['casu-marzu', 'stinking-bishop', 'synthetic-1', 'synthetic-3', 'synthetic-5', 'synthetic-7'],
  ...extra,
});
const nameOf = (id) => items.find((i) => i.id === id).name;
const tierOf = (name) => items.find((i) => i.name === name).tier;

test('pickBoard pins up `count` distinct cheeses from the list', () => {
  const { title, names } = pickBoard(seeded(1), board(), items, new Set());
  assert.equal(title, 'FRESH IN:');
  assert.equal(names.length, 4);
  assert.equal(new Set(names).size, 4);
  const allowed = new Set(board().ids.map(nameOf));
  assert.ok(names.every((n) => allowed.has(n)));
});

test('pickBoard is repeatable for a seed and varies between seeds', () => {
  const a = pickBoard(seeded(3), board(), items, new Set()).names;
  assert.deepEqual(pickBoard(seeded(3), board(), items, new Set()).names, a);
  const seen = new Set();
  for (let seed = 1; seed <= 20; seed++) seen.add(pickBoard(seeded(seed), board(), items, new Set()).names.join());
  assert.ok(seen.size > 1, 'every seed gave the same board');
});

test('pickBoard leaves out cheeses already requested', () => {
  const requested = new Set(['casu-marzu', 'stinking-bishop', 'synthetic-1']);
  const { names } = pickBoard(seeded(2), board(), items, requested);
  assert.equal(names.length, 4);
  assert.ok(names.every((n) => !requested.has(items.find((i) => i.name === n).id)));
});

test('pickBoard skips names too long for the paper', () => {
  const longName = items.find((i) => i.id === 'vacherin-mont-d-or');
  assert.ok([...longName.name].length > BOARD_MAX_NAME);
  for (let seed = 1; seed <= 10; seed++) {
    const { names } = pickBoard(seeded(seed), board({ ids: [...board().ids, 'vacherin-mont-d-or'] }), items, new Set());
    assert.ok(!names.includes(longName.name));
    assert.ok(names.every((n) => [...n].length <= BOARD_MAX_NAME));
  }
});

test('pickBoard tops up from other rare cheeses when too few remain, never from common ones or repeats', () => {
  const requested = new Set(['casu-marzu', 'stinking-bishop', 'synthetic-1', 'synthetic-3', 'synthetic-5']);
  const { names } = pickBoard(seeded(5), board({ count: 5 }), items, requested);
  assert.equal(names.length, 5);
  assert.equal(new Set(names).size, 5);
  assert.ok(names.includes(nameOf('synthetic-7')), 'the one listed cheese left is used first');
  assert.ok(names.every((n) => tierOf(n) === 3));
  assert.ok(names.every((n) => !requested.has(items.find((i) => i.name === n).id)));
});

test('pickBoard ignores unknown ids and never shows more rows than the paper holds', () => {
  const { names } = pickBoard(seeded(1), board({ count: 50, ids: ['no-such-cheese', ...board().ids] }), items, new Set());
  assert.equal(names.length, BOARD_MAX_ROWS);
});

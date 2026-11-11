import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { ExcusePicker, ExcuseKind, levelForProgress } from '../src/core/excuses.js';
import { makeExcuses, makeParts, seeded } from './fixtures.js';

const item = (id = 'brie', name = 'Brie') => ({ id, name });

describe('levelForProgress', () => {
  test('escalates through a round', () => {
    assert.equal(levelForProgress(1, 5), 1);
    assert.equal(levelForProgress(2, 5), 2);
    assert.equal(levelForProgress(3, 5), 2);
    assert.equal(levelForProgress(4, 5), 3);
    assert.equal(levelForProgress(1, 15), 1);
    assert.equal(levelForProgress(14, 15), 3);
  });

  test('three thresholds give four levels', () => {
    const t = [0.2, 0.4, 0.6];
    assert.deepEqual([1, 3, 5, 7].map((i) => levelForProgress(i, 10, t)), [1, 2, 3, 4]);
    assert.equal(levelForProgress(10, 10, t), 4);
  });

  const blend = (round) => ({ round, totalRounds: 10, withinRoundWeight: 0.3 });
  const T4 = [0.2, 0.4, 0.6];

  test('blending in the whole game makes round 1 mild and round 10 bleak from the first request', () => {
    assert.equal(levelForProgress(1, 5, T4, blend(1)), 1);
    assert.equal(levelForProgress(1, 50, T4, blend(10)), 4);
  });

  test('a later round is never calmer than an earlier one at the same point', () => {
    for (const within of [0.1, 0.5, 1]) {
      let previous = 0;
      for (let round = 1; round <= 10; round++) {
        const level = levelForProgress(within * 10, 10, T4, blend(round));
        assert.ok(level >= previous, `round ${round} at ${within}: level ${level} < ${previous}`);
        previous = level;
      }
    }
  });

  test('without game context, or with a weight of 1, only the round counts', () => {
    assert.equal(levelForProgress(1, 10, T4, { round: 10, totalRounds: 10, withinRoundWeight: 1 }), 1);
    assert.equal(levelForProgress(1, 10, T4, { round: 10 }), 1);
  });
});

describe('ExcusePicker', () => {
  test('never repeats an excuse id, premise or text across many draws', () => {
    const bank = makeExcuses(80);
    const picker = new ExcusePicker(bank, makeParts(), seeded(7), { itemSpecificChance: 0.5 });
    const ids = new Set();
    const premises = new Set();
    const texts = new Set();
    // 80 generic + 1 cheddar-specific excuses are usable for Cheddar; the Brie one is not.
    for (let i = 0; i < 81; i++) {
      const r = picker.next({ item: item('cheddar', 'Cheddar'), level: (i % 3) + 1 });
      assert.equal(r.kind, ExcuseKind.AUTHORED);
      assert.ok(!ids.has(r.id), `repeated id ${r.id}`);
      assert.ok(!premises.has(r.premise), `repeated premise ${r.premise}`);
      assert.ok(!texts.has(r.text), `repeated text ${r.text}`);
      ids.add(r.id);
      premises.add(r.premise);
      texts.add(r.text);
    }
  });

  test('shared premises are retired together', () => {
    const bank = [
      { id: 'a', premise: 'same', level: 1, text: 'A {item}' },
      { id: 'b', premise: 'same', level: 1, text: 'B {item}' },
      { id: 'c', premise: 'other', level: 1, text: 'C {item}' },
    ];
    const picker = new ExcusePicker(bank, null, seeded(3));
    const first = picker.next({ item: item(), level: 1 });
    const second = picker.next({ item: item(), level: 1 });
    assert.notEqual(first.premise, second.premise);
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.GIVE_UP);
  });

  test('prefers the requested level', () => {
    const picker = new ExcusePicker(makeExcuses(30).filter((e) => !e.itemIds), null, seeded(2));
    for (let i = 0; i < 5; i++) assert.equal(picker.next({ item: item(), level: 3 }).level, 3);
  });

  test('falls back to nearby levels when a level is exhausted', () => {
    const bank = [
      { id: 'a', premise: 'p1', level: 1, text: 'one {item}' },
      { id: 'b', premise: 'p2', level: 2, text: 'two {item}' },
    ];
    const picker = new ExcusePicker(bank, null, seeded(4));
    assert.equal(picker.next({ item: item(), level: 3 }).level, 2);
    assert.equal(picker.next({ item: item(), level: 3 }).level, 1);
  });

  test('uses cheese-specific excuses for that cheese only', () => {
    const picker = new ExcusePicker(makeExcuses(20), null, seeded(5), { itemSpecificChance: 1 });
    const r = picker.next({ item: item('brie', 'Brie'), level: 3 });
    assert.equal(r.id, 'c-1');
    const other = picker.next({ item: item('stilton', 'Stilton'), level: 1 });
    assert.ok(!other.id.startsWith('c-'));
  });

  test('item-specific excuses are not forced when chance is zero', () => {
    const picker = new ExcusePicker(makeExcuses(20), null, seeded(5), { itemSpecificChance: 0 });
    assert.ok(!picker.next({ item: item('brie', 'Brie'), level: 3 }).id.startsWith('c-'));
  });

  test('exhausted bank falls back to unique generated excuses, then gives up', () => {
    const bank = makeExcuses(3);
    const parts = makeParts(); // 3 * 3 * 2 = 18 combinations
    const picker = new ExcusePicker(bank, parts, seeded(11));
    const seen = new Set();
    let generated = 0;
    let gaveUp = false;
    for (let i = 0; i < 40; i++) {
      const r = picker.next({ item: item(), level: 2 });
      if (r.kind === ExcuseKind.GIVE_UP) {
        gaveUp = true;
        break;
      }
      assert.ok(!seen.has(r.text), `repeated: ${r.text}`);
      seen.add(r.text);
      if (r.kind === ExcuseKind.GENERATED) generated += 1;
    }
    assert.equal(generated, 18);
    assert.ok(gaveUp);
  });

  test('gives up straight away with no bank and no generator', () => {
    const picker = new ExcusePicker([], null, seeded(1));
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.GIVE_UP);
  });

  test('wording that differs only by case, spacing or end punctuation is the same excuse', () => {
    const bank = [
      { id: 'a', premise: 'p1', level: 1, text: 'No cheese today.' },
      { id: 'b', premise: 'p2', level: 1, text: 'no  CHEESE today!' },
    ];
    const picker = new ExcusePicker(bank, null, seeded(6));
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.AUTHORED);
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.GIVE_UP);
  });

  test('a generated excuse never reuses wording an authored one already showed', () => {
    const parts = { leads: ['We have no'], clauses: ['today'], closers: ['.'] };
    const bank = [{ id: 'a', premise: 'p1', level: 1, text: 'We have no Brie today.' }];
    const picker = new ExcusePicker(bank, parts, seeded(8));
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.AUTHORED);
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.GIVE_UP);
  });

  test('reset forgets everything, so a new playthrough starts with a full bank', () => {
    const picker = new ExcusePicker(makeExcuses(5).filter((e) => !e.itemIds), null, seeded(9));
    const first = [];
    for (let i = 0; i < 5; i++) first.push(picker.next({ item: item(), level: 1 }).id);
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.GIVE_UP);
    picker.reset();
    assert.equal(picker.remainingAuthored(), 5);
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.AUTHORED);
  });

  test('state persists across calls (non-repetition spans rounds) and reset clears it', () => {
    const bank = [{ id: 'a', premise: 'p', level: 1, text: 'x {item}' }];
    const picker = new ExcusePicker(bank, null, seeded(1));
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.AUTHORED);
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.GIVE_UP);
    picker.reset();
    assert.equal(picker.next({ item: item(), level: 1 }).kind, ExcuseKind.AUTHORED);
  });

  test('substitutes the item name', () => {
    const picker = new ExcusePicker([{ id: 'a', premise: 'p', level: 1, text: 'No {item} for {item}.' }], null, seeded(1));
    assert.equal(picker.next({ item: item('x', 'Red Leicester'), level: 1 }).text, 'No Red Leicester for Red Leicester.');
  });
});

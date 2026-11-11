import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { LinePicker } from '../src/core/lines.js';
import { seeded } from './fixtures.js';

const lines = () => ({
  plain: ['p1', 'p2', 'p3'],
  tiered: { 1: ['calm a', 'calm b'], 2: ['sour a', 'sour b'], 4: ['bleak a', 'bleak b'] },
  sold: { 1: ['s1 {item}', 's1b {item}'], 2: ['s2 {item}', 's2b {item}'] },
  soldDark: { 1: ['d1 {item}', 'd1b {item}'] },
});

describe('LinePicker', () => {
  test('plain lists are served from a bag with no repeats until the bag is empty', () => {
    const picker = new LinePicker(lines(), seeded(4));
    const first = [picker.line('plain'), picker.line('plain'), picker.line('plain')];
    assert.equal(new Set(first).size, 3);
    assert.notEqual(picker.line('plain'), first[2]);
  });

  test('tiered groups use the tier for the escalation level', () => {
    const picker = new LinePicker(lines(), seeded(1));
    assert.match(picker.line('tiered', {}, 1), /^calm/);
    assert.match(picker.line('tiered', {}, 2), /^sour/);
    assert.match(picker.line('tiered', {}, 4), /^bleak/);
  });

  test('a level with no tier of its own uses the nearest tier that has lines', () => {
    const picker = new LinePicker(lines(), seeded(1));
    assert.match(picker.line('tiered', {}, 3), /^(sour|bleak)/);
    assert.match(picker.line('tiered', {}, 9), /^bleak/);
    assert.match(picker.line('tiered', {}, 0), /^calm/);
  });

  test('each tier keeps its own bag, so tiers do not starve each other', () => {
    const picker = new LinePicker(lines(), seeded(2));
    const calm = new Set([picker.line('tiered', {}, 1), picker.line('tiered', {}, 4), picker.line('tiered', {}, 1)]);
    assert.ok(calm.has('calm a') && calm.has('calm b'));
  });

  test('dotted keys select a sub-group directly and fill placeholders', () => {
    const picker = new LinePicker(lines(), seeded(3));
    assert.match(picker.line('sold.2', { item: 'Brie' }, 4), /^s2b? Brie$/);
    assert.match(picker.line('soldDark.1', { item: 'Brie' }), /^d1b? Brie$/);
  });

  test('missing keys and sub-groups give an empty string', () => {
    const picker = new LinePicker(lines(), seeded(3));
    assert.equal(picker.line('nope'), '');
    assert.equal(picker.line('soldDark.3', { item: 'x' }), '');
  });

  test('sequence returns every line of the nearest tier, in order, every time', () => {
    const picker = new LinePicker(lines(), seeded(1));
    assert.deepEqual(picker.sequence('tiered', {}, 2), ['sour a', 'sour b']);
    assert.deepEqual(picker.sequence('tiered', {}, 2), ['sour a', 'sour b']);
    assert.deepEqual(picker.sequence('tiered', {}, 3), ['sour a', 'sour b']);
    assert.deepEqual(picker.sequence('tiered', {}, 9), ['bleak a', 'bleak b']);
    assert.deepEqual(picker.sequence('plain'), ['p1', 'p2', 'p3']);
    assert.deepEqual(picker.sequence('sold.1', { item: 'Brie' }), ['s1 Brie', 's1b Brie']);
    assert.deepEqual(picker.sequence('nope'), []);
  });

  test('sequence does not disturb the shuffled bags', () => {
    const picker = new LinePicker(lines(), seeded(4));
    picker.sequence('plain');
    const seen = new Set([picker.line('plain'), picker.line('plain'), picker.line('plain')]);
    assert.equal(seen.size, 3);
  });
});

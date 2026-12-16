// Tips: the picker, the loading-screen timing and drawing, the title-screen ticker, and the tips.json validator.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { TipPicker } from '../src/core/tips.js';
import { mulberry32 } from '../src/core/rng.js';
import { T, TIP, walkEnd, drawLoading } from '../src/scenes/walk.js';
import { titleBanner, TICKER } from '../src/ui/ticker.js';
import { loadShop } from '../src/data/loader.js';
import { nodeReader } from '../tools/node-reader.mjs';
import { validateTips, TIP_MAX_LENGTH } from '../tools/validate-tips.mjs';
import { validateBundle } from '../tools/validate-data.mjs';

const doc = (groups, chance) => ({ version: 1, ...(chance === undefined ? {} : { chance }), groups });

describe('TipPicker', () => {
  const tips = doc({ any: ['a1', 'a2', 'a3'], shop: ['s1', 's2'], wine: ['w1', 'w2'] });

  test('shows every tip in the pool before repeating one', () => {
    const picker = new TipPicker(tips, mulberry32(3));
    const shown = Array.from({ length: 5 }, () => picker.next('shop'));
    assert.deepEqual([...shown].sort(), ['a1', 'a2', 'a3', 's1', 's2']);
  });

  test('never repeats a tip straight away, even as the pool starts again', () => {
    const picker = new TipPicker(tips, mulberry32(11));
    let previous = null;
    for (let i = 0; i < 60; i += 1) {
      const tip = picker.next('shop');
      assert.notEqual(tip, previous);
      previous = tip;
    }
  });

  test('draws only from the requested groups plus "any"', () => {
    const picker = new TipPicker(tips, mulberry32(5));
    const allowed = new Set(['a1', 'a2', 'a3', 'w1', 'w2']);
    for (let i = 0; i < 40; i += 1) assert.ok(allowed.has(picker.next('wine')));
  });

  test('a topic with no group still gets the general tips', () => {
    const picker = new TipPicker(tips, mulberry32(5));
    assert.ok(['a1', 'a2', 'a3'].includes(picker.next('stockroom')));
  });

  test('returns null when there are no tips at all', () => {
    for (const empty of [null, undefined, doc({}), doc({ any: [] })]) {
      const picker = new TipPicker(empty, mulberry32(1));
      assert.equal(picker.next('shop'), null);
      assert.equal(picker.maybe('shop'), null);
    }
  });

  test('maybe() honours the chance from the file', () => {
    const never = new TipPicker(doc({ any: ['x1', 'x2'] }, 0), mulberry32(2));
    const always = new TipPicker(doc({ any: ['x1', 'x2'] }, 1), mulberry32(2));
    for (let i = 0; i < 30; i += 1) {
      assert.equal(never.maybe(), null);
      assert.ok(always.maybe());
    }
  });

  test('maybe() shows a tip some of the time at the default chance', () => {
    const picker = new TipPicker(doc({ any: ['x1', 'x2'] }), mulberry32(9));
    const shown = Array.from({ length: 200 }, () => picker.maybe()).filter(Boolean).length;
    assert.ok(shown > 80 && shown < 160, `${shown} of 200`);
  });

  test('topics() lists every group', () => {
    assert.deepEqual(new TipPicker(tips, mulberry32(1)).topics(), ['any', 'shop', 'wine']);
  });
});

describe('loading screen tip', () => {
  const recorder = () => {
    const texts = [];
    return { texts, clear() {}, rect() {}, text: (str, x, y, color) => texts.push({ str, x, y, color }) };
  };
  const tip = 'Ask Mr Rindley for vegan cheese and read his notice board. It lists what is fresh in.';

  test('a walk with no tip ends on the usual timeline', () => {
    assert.equal(walkEnd(null), T.end);
  });

  test('a tip holds the loader long enough to type it out and read it', () => {
    assert.equal(walkEnd(tip), T.load + TIP.from + tip.length * TIP.charMs + TIP.holdMs);
    assert.ok(walkEnd(tip) > T.end);
  });

  test('nothing is drawn before READY, then the tip types out', () => {
    const early = recorder();
    drawLoading(early, TIP.from - 1, 'Cheese shop', { tip });
    assert.ok(!early.texts.some((t) => t.str === 'TIP:'));

    const typing = recorder();
    drawLoading(typing, TIP.from + 10 * TIP.charMs, 'Cheese shop', { tip });
    assert.ok(typing.texts.some((t) => t.str === 'TIP:' && t.y === TIP.y));
    const shown = typing.texts.filter((t) => t.y > TIP.y).map((t) => t.str).join('');
    assert.equal(shown, tip.toUpperCase().slice(0, 10));

    const done = recorder();
    drawLoading(done, walkEnd(tip) - T.load, 'Cheese shop', { tip });
    const full = done.texts.filter((t) => t.y > TIP.y).map((t) => t.str).join(' ');
    assert.equal(full, tip.toUpperCase());
  });

  test('reduced motion shows the whole tip at once', () => {
    const screen = recorder();
    drawLoading(screen, TIP.from, 'Cheese shop', { tip, reduced: true });
    assert.equal(screen.texts.filter((t) => t.y > TIP.y).map((t) => t.str).join(' '), tip.toUpperCase());
  });

  test('without a tip the loader is unchanged', () => {
    const screen = recorder();
    drawLoading(screen, 3000, 'Cheese shop');
    assert.ok(!screen.texts.some((t) => t.str === 'TIP:'));
  });
});

describe('title ticker', () => {
  const tip = 'Read the notice boards.';
  const text = `TIP: ${tip.toUpperCase()}`;

  test('shows the tagline until the tip is due, and always when there is no tip', () => {
    assert.deepEqual(titleBanner(0, tip), { kind: 'tagline' });
    assert.deepEqual(titleBanner(TICKER.taglineMs - 1, tip), { kind: 'tagline' });
    assert.deepEqual(titleBanner(60000, null), { kind: 'tagline' });
  });

  test('the tip scrolls in from the right edge and moves left', () => {
    const first = titleBanner(TICKER.taglineMs, tip);
    assert.deepEqual(first, { kind: 'scroll', x: TICKER.width, text });
    const later = titleBanner(TICKER.taglineMs + 1000, tip);
    assert.equal(later.kind, 'scroll');
    assert.equal(later.x, TICKER.width - TICKER.speed);
  });

  test('it is done once the last letter has left the screen', () => {
    const travel = ((TICKER.width + text.length * 8) / TICKER.speed) * 1000;
    assert.equal(titleBanner(TICKER.taglineMs + travel - 100, tip).kind, 'scroll');
    assert.equal(titleBanner(TICKER.taglineMs + travel + 100, tip).kind, 'done');
  });

  test('reduced motion pages through rows that fit the screen, then finishes', () => {
    const long = 'Every shopkeeper has a pet hate. Ask for it and he may let a few secrets slip.';
    const pages = [];
    for (let t = TICKER.taglineMs; ; t += TICKER.pageMs) {
      const banner = titleBanner(t, long, { reduced: true });
      if (banner.kind === 'done') break;
      assert.equal(banner.kind, 'page');
      assert.ok(banner.text.length <= TICKER.cols);
      pages.push(banner.text);
    }
    assert.ok(pages.length >= 2);
    assert.equal(pages.join(' '), `TIP: ${long.toUpperCase()}`);
  });
});

describe('tips.json validation', () => {
  const good = ['Every shopkeeper has a pet hate and a very loud voice.', 'Read the notice boards, then ask for what is written on them.'];
  const check = (tipsDoc, { tripIds = new Set(['wine']), hates = [] } = {}) => {
    const errors = [];
    const warnings = [];
    validateTips({ doc: tipsDoc, tripIds, hates, err: (m) => errors.push(m), warn: (m) => warnings.push(m) });
    return { errors, warnings };
  };
  const base = () => ({ any: Array.from({ length: 6 }, (_, i) => `General tip number ${i + 1} for everyone.`), wine: [...good] });
  const withTip = (tip) => ({ groups: { ...base(), wine: [tip, good[0]] } });

  test('accepts a well-formed file', () => {
    assert.deepEqual(check({ chance: 0.5, groups: base() }).errors, []);
  });

  test('rejects words that hint at a second offence', () => {
    for (const tip of [
      'Ask for it again and see what happens next time.',
      'Ask for it twice and you will be thrown out of here.',
      'Do this once and the keeper will lock you in a cage.',
      'Too many strikes and the game is over for you.',
    ]) {
      assert.ok(check(withTip(tip)).errors.some((e) => /hint at what a repeat costs/.test(e)), tip);
    }
  });

  test('rejects tips that are too long, too short, repeated, non-ASCII or hold placeholders', () => {
    assert.ok(check(withTip('Hi there.')).errors.some((e) => /characters/.test(e)));
    assert.ok(check(withTip('x'.repeat(TIP_MAX_LENGTH + 1))).errors.some((e) => /characters/.test(e)));
    assert.ok(check(withTip('A tip with a curly \u2019 quote in the middle of it.')).errors.some((e) => /ASCII/.test(e)));
    assert.ok(check(withTip('A tip that asks for {item} by its first name.')).errors.some((e) => /placeholders/.test(e)));
    assert.ok(check({ groups: { ...base(), wine: [good[0], good[0].toUpperCase()] } }).errors.some((e) => /repeats/.test(e)));
  });

  test('rejects a bad chance, a missing "any" group and unknown groups', () => {
    assert.ok(check({ chance: 2, groups: base() }).errors.some((e) => /chance/.test(e)));
    assert.ok(check({ groups: { wine: good } }).errors.some((e) => /groups.any is required/.test(e)));
    assert.ok(check({ groups: { ...base(), tower: good } }).errors.some((e) => /not a group the game uses/.test(e)));
    assert.ok(check({ groups: { ...base(), wine: [good[0]] } }).errors.some((e) => /at least 2/.test(e)));
  });

  test('warns when a pet hate is never mentioned', () => {
    const hates = [{ id: 'vegan', words: ['vegan', 'plant based'] }];
    assert.ok(check({ groups: base() }, { hates }).warnings.some((w) => /vegan/.test(w)));
    const mentioned = { groups: { ...base(), wine: ['Ask Mr Rindley for vegan cheese and read the board.', good[0]] } };
    assert.deepEqual(check(mentioned, { hates }).warnings, []);
  });
});

describe('shipped tips', () => {
  test('every tip passes the validator and the banned-phrase scan', async () => {
    const bundle = await loadShop('cheese-shop', nodeReader());
    assert.ok(bundle.tips, 'the cheese shop should ship tips');
    const { errors, warnings, stats } = validateBundle(bundle, 'cheese-shop');
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings.filter((w) => w.startsWith('tips.json')), []);
    assert.ok(stats.tips.tips >= 20);
  });

  test('there is a tip for every errand, the maze and the duels, plus the shop', async () => {
    const bundle = await loadShop('cheese-shop', nodeReader());
    const groups = bundle.tips.groups;
    for (const id of ['any', 'shop', 'duel', ...bundle.errands.map((e) => e.id), ...bundle.mazes.map((m) => m.id)]) {
      assert.ok(groups[id]?.length >= 2, `no tips for ${id}`);
    }
  });
});

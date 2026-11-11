// Content tests: the shipped JSON data must satisfy the game's contract (see tools/validate-data.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShopIndex } from '../src/data/loader.js';
import { Game } from '../src/core/game.js';
import { mulberry32 } from '../src/core/rng.js';
import { nodeReader } from '../tools/node-reader.mjs';
import { validateShop, validateBundle } from '../tools/validate-data.mjs';

const index = await loadShopIndex(nodeReader());

for (const shop of index.shops) {
  test(`data: ${shop.id} passes validation`, async () => {
    const { errors, stats } = await validateShop(shop.id);
    assert.deepEqual(errors, [], `\n${errors.join('\n')}\n(stats: ${JSON.stringify(stats)})`);
  });
}

test('data: the cheese shop ends with a kill screen after round 10 (275 cheeses)', async () => {
  const { bundle } = await validateShop('cheese-shop');
  assert.equal(bundle.config.rounds.killScreen, 10);
  assert.equal(new Game(bundle).cumulativeRequired(10), 275);
  assert.ok(bundle.items.length >= 275, `only ${bundle.items.length} cheeses`);
});

test('data: a full 10-round playthrough never repeats an excuse and ends in the kill screen', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const noBluffs = { ...bundle, config: { ...bundle.config, bluff: { ...bundle.config.bluff, chance: 0 } } };
  const game = new Game(noBluffs, { rng: mulberry32(11) });
  game.start();
  const texts = new Set();
  const premises = new Set();
  let kill = null;
  let next = 0;
  while (game.phase !== 'gameOver') {
    const result = game.phase === 'roundWon' ? game.advance() : game.submit(bundle.items[next++].name);
    for (const e of result.events) {
      if (e.type === 'say' && e.kind === 'excuse') {
        assert.ok(!texts.has(e.text), `repeated excuse: ${e.text}`);
        assert.ok(!premises.has(e.meta.premise), `repeated premise: ${e.meta.premise}`);
        texts.add(e.text);
        premises.add(e.meta.premise);
      }
      if (e.type === 'killScreen') kill = e;
    }
  }
  assert.equal(next, 275);
  assert.equal(game.roundsCleared, 10);
  assert.equal(kill?.total, 275);
  assert.equal(texts.size, 265, 'every request but the last of each round got a different excuse');
});

test('data: excuses never repeat in any playthrough (many seeds, shuffled requests, bluffs on)', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const key = (t) => t.toLowerCase().replace(/\s+/g, ' ').trim();
  for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
    const rng = mulberry32(seed);
    const game = new Game(bundle, { rng });
    game.start();
    const ids = new Set();
    const premises = new Set();
    const texts = new Set();
    // a fresh shuffle each run, so cheese-specific excuses meet the cheeses in different orders
    const order = [...bundle.items];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let next = 0;
    let excuses = 0;
    let guard = 0;
    while (game.phase !== 'gameOver' && next < order.length && guard++ < 2000) {
      let result;
      if (game.phase === 'roundWon') result = game.advance();
      else if (game.phase === 'bluff') {
        const offer = bundle.offers.find((o) => o.id === game.snapshot().offer.id);
        result = game.answerBluff(offer.real ? 'real' : 'invented');
      } else if (game.phase === 'confirm') result = game.answerConfirm(true);
      else result = game.submit(order[next++].name);
      for (const e of result.events) {
        if (e.type !== 'say' || e.kind !== 'excuse') continue;
        excuses += 1;
        assert.ok(!ids.has(e.meta.id), `seed ${seed}: repeated excuse id ${e.meta.id}`);
        assert.ok(!premises.has(e.meta.premise), `seed ${seed}: repeated premise ${e.meta.premise}`);
        assert.ok(!texts.has(key(e.text)), `seed ${seed}: repeated excuse: ${e.text}`);
        ids.add(e.meta.id);
        premises.add(e.meta.premise);
        texts.add(key(e.text));
      }
    }
    assert.ok(excuses > 20, `seed ${seed}: only ${excuses} excuses were shown`);
    assert.equal(game.phase, 'gameOver', `seed ${seed}: the playthrough should reach the kill screen`);
  }
});

test('data: validation rejects a kill-screen round the item list cannot fill', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const short = validateBundle({ ...bundle, items: bundle.items.slice(0, 200) }, 'cheese-shop');
  assert.ok(short.errors.some((e) => /cannot fill 10 rounds/.test(e)), short.errors.join('\n'));
  const noText = validateBundle({ ...bundle, config: { ...bundle.config, killScreen: undefined } }, 'cheese-shop');
  assert.ok(noText.errors.some((e) => /"killScreen" text block is missing/.test(e)), noText.errors.join('\n'));
  const tooLong = validateBundle({ ...bundle, config: { ...bundle.config, killScreen: { ...bundle.config.killScreen, error: '?OUT OF {product} ERROR IN {total} AND VERY MUCH MORE' } } }, 'cheese-shop');
  assert.ok(tooLong.errors.some((e) => /max 38/.test(e)), tooLong.errors.join('\n'));
});

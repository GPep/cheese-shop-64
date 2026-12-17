// Content tests: the shipped JSON data must satisfy the game's contract (see tools/validate-data.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShopIndex } from '../src/data/loader.js';
import { Game } from '../src/core/game.js';
import { Errand } from '../src/core/errand.js';
import { mulberry32 } from '../src/core/rng.js';
import { nodeReader } from '../tools/node-reader.mjs';
import { validateShop, validateBundle } from '../tools/validate-data.mjs';
import { groupTexts, OUT_CALLBACK_RE, WARN_THREAT_RE } from '../tools/validate-pethates.mjs';
import { playMaze } from './fixtures.js';

const index = await loadShopIndex(nodeReader());

for (const shop of index.shops) {
  test(`data: ${shop.id} passes validation`, async () => {
    const { errors, stats } = await validateShop(shop.id);
    assert.deepEqual(errors, [], `\n${errors.join('\n')}\n(stats: ${JSON.stringify(stats)})`);
  });
}

/** The riddle the player is looking at, answered right (or deliberately wrong). */
function answerRiddle(game, bundle, { right = true } = {}) {
  const view = game.snapshot().bonus;
  const riddle = bundle.riddles.find((r) => r.question === view.question);
  assert.ok(riddle, `unknown riddle: ${view.question}`);
  const correct = view.choices.indexOf(riddle.answer);
  assert.ok(correct >= 0, `answer missing from the choices of ${riddle.id}`);
  return game.answerRiddle(right ? correct : (correct + 1) % view.choices.length);
}

/** The next product on the current errand's shelves that the player has not yet asked for. */
function nextErrandItem(game, bundle) {
  const def = bundle.errands.find((e) => e.id === game.snapshot().errand.id);
  return def.items.find((i) => !game.errand.ids.has(i.id));
}

/** Plays the real shop (no bluffs, duels and the stockroom won) until the player is standing in the given errand's shop. */
async function reachErrand(id, seed) {
  const { bundle } = await validateShop('cheese-shop');
  const noBluffs = { ...bundle, config: { ...bundle.config, bluff: { ...bundle.config.bluff, chance: 0 } } };
  const game = new Game(noBluffs, { rng: mulberry32(seed) });
  game.start();
  for (let guard = 0; guard < 4000 && !(game.phase === 'errand' && game.errand.id === id); guard++) {
    if (game.phase === 'roundWon') game.advance();
    else if (game.phase === 'bonus') answerRiddle(game, bundle);
    else if (game.phase === 'errand') game.submit(nextErrandItem(game, bundle).name);
    else if (game.phase === 'errandWon') game.returnFromErrand();
    else if (game.phase === 'maze') playMaze(game);
    else if (game.phase === 'mazeWon') game.returnFromMaze();
    else {
      const asked = new Set(game.requested.map((r) => r.id));
      game.submit(bundle.items.find((i) => !asked.has(i.id)).name);
    }
  }
  assert.equal(game.errand?.id, id, `seed ${seed}: never reached the ${id} errand`);
  return { game, bundle, def: bundle.errands.find((e) => e.id === id) };
}

test('data: the cheese shop ends with a kill screen after round 20 (137 cheeses)', async () => {
  const { bundle } = await validateShop('cheese-shop');
  assert.equal(bundle.config.rounds.killScreen, 20);
  assert.equal(new Game(bundle).cumulativeRequired(20), 137);
  assert.ok(bundle.items.length >= 137, `only ${bundle.items.length} cheeses`);
});

test('data: rounds ask for 5 cheeses (1-9), then 7 (10-15), then 10 from round 16 on', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const game = new Game(bundle);
  const sizes = Array.from({ length: 20 }, (_, i) => game.requiredFor(i + 1));
  assert.deepEqual(sizes, [...Array(9).fill(5), ...Array(6).fill(7), ...Array(5).fill(10)]);
  assert.equal(game.cumulativeRequired(9), 45);
  assert.equal(game.cumulativeRequired(15), 87);
  assert.equal(game.cumulativeRequired(20), 137);
});

test('data: Mr Rindley comments on the rise to 7 at the start of round 10 and complains about the rise to 10 at round 16, and only then', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const noExtras = { ...bundle, errands: [], mazes: [], config: { ...bundle.config, bonus: undefined, bluff: { ...bundle.config.bluff, chance: 0 } } };
  const game = new Game(noExtras, { rng: mulberry32(2) });
  game.start();
  const raised = [];
  let next = 0;
  while (game.round < 17) {
    const result = game.phase === 'roundWon' ? game.advance() : game.submit(bundle.items[next++].name);
    for (const e of result.events) {
      if (e.type === 'say' && e.kind === 'roundRaise') raised.push({ round: game.round, text: e.text });
    }
  }
  assert.deepEqual(raised.map((r) => r.round), [10, 10, 16, 16, 16]);
  assert.match(raised[0].text, /Round 10 already/);
  assert.match(raised[1].text, /7 different cheeses a round now, not 5/);
  assert.match(raised[2].text, /Round 16 already/);
  assert.match(raised[4].text, /10 different cheeses a round now, not 7/);
});

test('data: with duels off, a full 20-round playthrough never repeats an excuse and ends in the kill screen', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const noBluffs = { ...bundle, errands: [], mazes: [], config: { ...bundle.config, bonus: undefined, bluff: { ...bundle.config.bluff, chance: 0 } } };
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
  assert.equal(next, 137);
  assert.equal(game.roundsCleared, 20);
  assert.equal(kill?.total, 137);
  assert.equal(texts.size, 117, 'every request but the last of each round got a different excuse');
});

test('data: winning the duels in rounds 3, 9 and 18 still reaches the kill screen, with fewer cheeses and no repeated excuse or riddle', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const noBluffs = { ...bundle, errands: [], mazes: [], config: { ...bundle.config, bluff: { ...bundle.config.bluff, chance: 0 } } };
  for (const seed of [11, 12, 13]) {
    const game = new Game(noBluffs, { rng: mulberry32(seed) });
    game.start();
    const texts = new Set();
    const riddles = new Set();
    const duelRounds = [];
    const prizes = [];
    let named = 0;
    let guard = 0;
    while (game.phase !== 'gameOver' && guard++ < 4000) {
      let result;
      if (game.phase === 'roundWon') result = game.advance();
      else if (game.phase === 'bonus') {
        riddles.add(game.snapshot().bonus.question);
        result = answerRiddle(game, bundle);
      } else {
        const asked = new Set(game.requested.map((r) => r.id));
        const item = bundle.items.find((i) => !asked.has(i.id));
        named += 1;
        result = game.submit(item.name);
      }
      for (const e of result.events) {
        if (e.type === 'say' && e.kind === 'excuse') {
          assert.ok(!texts.has(e.text), `seed ${seed}: repeated excuse: ${e.text}`);
          texts.add(e.text);
        }
        if (e.type === 'bonusStart') duelRounds.push(e.round);
        if (e.type === 'bonusEnd' && e.treasure) prizes.push(e.treasure.id ?? e.treasure);
      }
    }
    assert.equal(game.phase, 'gameOver', `seed ${seed}: the playthrough should end`);
    assert.equal(game.roundsCleared, 20);
    assert.deepEqual(duelRounds, [3, 9, 18]);
    assert.equal(prizes.length, 3);
    assert.equal(new Set(prizes).size, 3, 'three different prizes');
    for (const id of prizes) assert.equal(bundle.items.find((i) => i.id === id).tier, 3, `seed ${seed}: prize ${id} should be a rare cheese`);
    assert.equal(game.basket.length, 20, `seed ${seed}: one purchase per cleared round`);
    assert.equal(new Set(game.basket.map((b) => b.id)).size, 20, 'nothing is bought twice');
    assert.deepEqual(game.basket.map((b) => b.round), Array.from({ length: 20 }, (_, i) => i + 1));
    assert.deepEqual(game.basket.filter((b) => b.how === 'bonus').map((b) => b.id), prizes);
    assert.ok(named < 137, `seed ${seed}: duels replace the rest of their rounds, so fewer than 137 cheeses (named ${named})`);
    assert.equal(game.requested.length, named + 3, 'the three prizes join the list');
    assert.ok(riddles.size >= 12, `seed ${seed}: only ${riddles.size} different riddles were asked`);
  }
});

test('data: losing a duel ends the game with the bonus reason', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const noBluffs = { ...bundle, config: { ...bundle.config, bluff: { ...bundle.config.bluff, chance: 0 } } };
  const game = new Game(noBluffs, { rng: mulberry32(4) });
  game.start();
  let next = 0;
  let last;
  while (game.phase !== 'gameOver') {
    if (game.phase === 'roundWon') last = game.advance();
    else if (game.phase === 'bonus') last = answerRiddle(game, bundle, { right: false });
    else last = game.submit(bundle.items[next++].name);
  }
  assert.equal(game.roundsCleared, 2, 'thrown out during round 3');
  assert.equal(last.events.find((e) => e.type === 'gameOver')?.reason, 'bonus');
});

test('data: excuses never repeat in any playthrough (many seeds, shuffled requests, bluffs and duels on)', async () => {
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
      else if (game.phase === 'bonus') result = answerRiddle(game, bundle);
      else if (game.phase === 'bluff') {
        const offer = bundle.offers.find((o) => o.id === game.snapshot().offer.id);
        result = game.answerBluff(offer.real ? 'real' : 'invented');
      } else if (game.phase === 'confirm') result = game.answerConfirm(true);
      else if (game.phase === 'errand') result = game.submit(nextErrandItem(game, bundle).name);
      else if (game.phase === 'errandWon') result = game.returnFromErrand();
      else if (game.phase === 'maze') result = { events: playMaze(game) };
      else if (game.phase === 'mazeWon') result = game.returnFromMaze();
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

test('data: special offers never come before round 2, or before the third cheese of a round', async () => {
  const { bundle } = await validateShop('cheese-shop');
  assert.equal(bundle.config.bluff.minRound, 2);
  assert.equal(bundle.config.bluff.minRequestIndex, 3);
  const eager = { ...bundle, config: { ...bundle.config, bluff: { ...bundle.config.bluff, chance: 1, minGap: 0 } } };
  for (const seed of [1, 2, 3]) {
    const game = new Game(eager, { rng: mulberry32(seed) });
    game.start();
    const offers = [];
    for (let guard = 0; guard < 4000 && game.phase !== 'gameOver'; guard++) {
      let result;
      if (game.phase === 'roundWon') result = game.advance();
      else if (game.phase === 'bonus') result = answerRiddle(game, bundle);
      else if (game.phase === 'bluff') {
        const offer = bundle.offers.find((o) => o.id === game.snapshot().offer.id);
        result = game.answerBluff(offer.real ? 'real' : 'invented');
      } else if (game.phase === 'errand') result = game.submit(nextErrandItem(game, bundle).name);
      else if (game.phase === 'errandWon') result = game.returnFromErrand();
      else if (game.phase === 'maze') result = { events: playMaze(game) };
      else if (game.phase === 'mazeWon') result = game.returnFromMaze();
      else {
        const asked = new Set(game.requested.map((r) => r.id));
        result = game.submit(bundle.items.find((i) => !asked.has(i.id)).name);
      }
      if (result.events.some((e) => e.type === 'offer')) offers.push({ round: game.round, named: game.count });
    }
    assert.ok(offers.length > 5, `seed ${seed}: only ${offers.length} offers`);
    assert.ok(offers.some((o) => o.round === 2), `seed ${seed}: round 2 should be able to have an offer`);
    for (const o of offers) {
      assert.ok(o.round >= 2, `seed ${seed}: an offer came in round ${o.round}`);
      assert.ok(o.named >= 3, `seed ${seed}: an offer came after only ${o.named} cheeses in round ${o.round}`);
    }
  }
});

test('data: validation rejects a kill-screen round the item list cannot fill', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const short = validateBundle({ ...bundle, items: bundle.items.slice(0, 100) }, 'cheese-shop');
  assert.ok(short.errors.some((e) => /cannot fill 20 rounds/.test(e)), short.errors.join('\n'));
  const noText = validateBundle({ ...bundle, config: { ...bundle.config, killScreen: undefined } }, 'cheese-shop');
  assert.ok(noText.errors.some((e) => /"killScreen" text block is missing/.test(e)), noText.errors.join('\n'));
  const tooLong = validateBundle({ ...bundle, config: { ...bundle.config, killScreen: { ...bundle.config.killScreen, error: '?OUT OF {product} ERROR IN {total} AND VERY MUCH MORE' } } }, 'cheese-shop');
  assert.ok(tooLong.errors.some((e) => /max 38/.test(e)), tooLong.errors.join('\n'));
});

test('data: validation rejects broken duel data', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const errorsFor = (patch) => validateBundle({ ...bundle, ...patch }, 'cheese-shop').errors.join('\n');
  const withRiddle = (change) => ({ riddles: bundle.riddles.map((r, i) => (i === 0 ? { ...r, ...change } : r)) });
  const first = bundle.riddles[0];
  const withBonus = (change) => ({ config: { ...bundle.config, bonus: { ...bundle.config.bonus, ...change } } });
  const withTheme = (change) => ({ bonus: { ...bundle.bonus, themes: bundle.bonus.themes.map((t, i) => (i === 0 ? { ...t, ...change } : t)) } });

  assert.match(errorsFor(withRiddle({ distractors: [first.answer, ...first.distractors.slice(1)] })), /two choices that read the same/);
  assert.match(errorsFor(withRiddle({ question: `${first.question} Hint: ${first.answer}.` })), /contains its own answer/);
  assert.match(errorsFor(withRiddle({ answer: 'A very long answer indeed' })), /max 17/);
  assert.match(errorsFor(withRiddle({ question: 'Which caf\u00e9 cheese is this, the one with the long name and the dark rind?' })), /plain ASCII/);
  assert.match(errorsFor(withRiddle({ explanation: 'Something else entirely, with no mention of the answer at the start.' })), /must start with the answer/);
  assert.match(errorsFor(withRiddle({ sources: ['https://example.org/only-one'] })), /2\+ https source/);
  assert.match(errorsFor(withRiddle({ cheeseId: 'no-such-cheese' })), /is not an item/);
  assert.match(errorsFor({ riddles: bundle.riddles.slice(0, 10) }), /so every duel in a game gets fresh ones/);
  assert.match(errorsFor(withBonus({ schedule: [{ round: 20, theme: 'crypt' }] })), /final round/);
  assert.match(errorsFor(withBonus({ schedule: [{ round: 3, theme: 'nowhere' }] })), /unknown theme "nowhere"/);
  assert.match(errorsFor(withBonus({ schedule: [{ round: 3, theme: 'crypt' }, { round: 3, theme: 'tower' }] })), /round 3 twice/);
  assert.match(errorsFor(withTheme({ treasure: ['no-such-cheese', 'cheddar', 'brie', 'edam'] })), /not an item/);
  assert.match(errorsFor(withTheme({ treasure: ['cheddar', 'brie', 'edam', 'stilton'] })), /prizes must be rare/);
  assert.match(errorsFor(withTheme({ place: 'A PLACE WITH A VERY LONG NAME' })), /max 22/);

  const lines = bundle.bonus.themes[0].lines;
  const tweak = (key, tier, text) => withTheme({ lines: { ...lines, [key]: { ...lines[key], [tier]: [text, ...lines[key][tier].slice(1)] } } });
  assert.match(errorsFor(tweak('win', 1, 'You win, and get nothing at all.')), /lacks \{item\}/);
  assert.match(errorsFor(tweak('hit', 2, 'Correct, it was {answer} and {colour}.')), /unknown placeholder \{colour\}/);
  assert.match(errorsFor(tweak('hit', 2, 'Right. {pick}')), /unknown placeholder \{pick\}/);
  assert.match(errorsFor(tweak('arrive', 3, 'word '.repeat(40))), /rows/);
});

test('data: the first "blue cheese" gets the rant, the second ends the game, whatever the level', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const blue = bundle.config.petHates.find((h) => h.id === 'blue');
  assert.ok(blue.words.includes('blue'));
  for (const seed of [1, 2, 3]) {
    const game = new Game(bundle, { rng: mulberry32(seed) });
    game.start();
    const first = game.submit('blue cheese');
    const rant = first.events.filter((e) => e.type === 'say' && e.kind === 'petHate');
    assert.ok(rant.length >= 6, `seed ${seed}: the rant has only ${rant.length} parts`);
    assert.equal(first.state.phase, 'asking');
    assert.equal(first.state.count, 0);
    const second = game.submit('a Blue Cheese please');
    assert.equal(second.state.phase, 'gameOver');
    assert.equal(second.events.find((e) => e.type === 'gameOver').reason, 'ejected');
    assert.ok(second.events.some((e) => e.type === 'say' && e.kind === 'petHateEject'));
  }
});

test('data: the first "vegan cheese" shows the caged man, the second puts the player in the cage', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const vegan = bundle.config.petHates.find((h) => h.id === 'vegan');
  assert.equal(vegan.ending, 'caged');
  for (const seed of [1, 2, 3]) {
    const game = new Game(bundle, { rng: mulberry32(seed) });
    game.start();
    const first = game.submit('vegan cheese');
    const says = first.events.filter((e) => e.type === 'say');
    const ask = says.filter((e) => e.kind === 'veganAsk').map((e) => e.text);
    assert.deepEqual(ask, ['Do you know what happened to the last person to ask me for vegan cheese?', "Why don't you ask him."]);
    const cell = says.filter((e) => e.kind === 'veganCell1');
    assert.ok(cell.length >= 3 && cell.every((e) => e.scene === 'cage1' && e.who === 'other'));
    assert.equal(says.at(-1).kind, 'veganAfter');
    assert.equal(says.at(-1).scene, null);
    assert.equal(first.state.phase, 'asking');
    assert.equal(first.state.count, 0);

    const second = game.submit('Vegan cheese, please');
    assert.equal(second.state.phase, 'gameOver');
    assert.equal(second.events.find((e) => e.type === 'gameOver').reason, 'caged');
    const out = second.events.filter((e) => e.type === 'say');
    assert.equal(out[0].kind, 'veganInvite');
    assert.match(out[0].text, /Vegan cheese, please/);
    assert.ok(out.slice(1).every((e) => e.scene === 'cage2'));
    assert.equal(out.at(-1).kind, 'gameOver');
    assert.ok(out.some((e) => e.kind === 'veganCell2'));
  }
});

test('data: the vegan warning and invitation exist at every level of desperation', async () => {
  const { bundle } = await validateShop('cheese-shop');
  for (const progress of [0, 0.4, 0.7, 0.99]) {
    const game = new Game(bundle, { rng: mulberry32(9) });
    game.start();
    game.count = Math.floor((game.required - 1) * progress);
    const warning = game.submit('vegan cheese').events.filter((e) => e.type === 'say' && e.kind === 'veganAfter');
    assert.equal(warning.length, 1, `progress ${progress}`);
    const invite = game.submit('vegan cheese').events.filter((e) => e.type === 'say' && e.kind === 'veganInvite');
    assert.equal(invite.length, 1, `progress ${progress}`);
    assert.match(invite[0].text, /vegan cheese/i, 'the invitation repeats what the player said');
  }
});

test('data: the vegan joke pins up a "Fresh in:" board of real, rare cheeses beside the cage', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const vegan = bundle.config.petHates.find((h) => h.id === 'vegan');
  assert.equal(vegan.board.title, 'FRESH IN:');
  const byId = new Map(bundle.items.map((i) => [i.id, i]));
  for (const id of vegan.board.ids) {
    assert.equal(byId.get(id)?.tier, 3, `${id} must be a real, rare cheese`);
  }
  for (const seed of [1, 2, 3]) {
    const game = new Game(bundle, { rng: mulberry32(seed) });
    game.start();
    const first = game.submit('vegan cheese').events.filter((e) => e.type === 'say' && e.scene === 'cage1');
    const { title, names } = first[0].board;
    assert.equal(title, 'FRESH IN:');
    assert.equal(names.length, vegan.board.count);
    assert.equal(new Set(names).size, names.length);
    for (const name of names) assert.ok(game.matcher.findExact(name)?.tier === 3, `"${name}" on the board is not a rare cheese`);
    assert.ok(first.every((e) => e.board.names.join() === names.join()));
    const second = game.submit('vegan cheese').events.filter((e) => e.type === 'say' && e.scene === 'cage2');
    assert.ok(second.length >= 4 && second.every((e) => e.board.names.join() === names.join()), 'the same board hangs by the second cage, game-over line included');
  }
});

test('data: the caged man points the player at the notice board', async () => {
  const { bundle } = await validateShop('cheese-shop');
  assert.ok(bundle.lines.veganCell1.some((t) => /notice board/i.test(t) && /Fresh in/.test(t)));
  assert.ok(bundle.lines.veganCell2.some((t) => /Fresh in/.test(t)));
});

test('data: the first "cheesecake" gets a dessert-cheese rant, the second ends the game', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const hate = bundle.config.petHates.find((h) => h.id === 'cheesecake');
  assert.equal(hate.ending, 'ejected');
  for (const word of ['Cheesecake', 'cheese cake', 'New York cheesecake', 'a slice of cheesecake please']) {
    const game = new Game(bundle, { rng: mulberry32(4) });
    game.start();
    assert.equal(game.submit(word).events.find((e) => e.type === 'petHate')?.id, 'cheesecake', word);
  }
  for (const seed of [1, 2, 3]) {
    const game = new Game(bundle, { rng: mulberry32(seed) });
    game.start();
    const first = game.submit('cheesecake');
    const rant = first.events.filter((e) => e.type === 'say' && e.kind === 'cheesecake');
    assert.ok(rant.length >= 6, `seed ${seed}: the rant has only ${rant.length} parts`);
    assert.ok(rant.every((e) => e.who === 'monger' && e.scene === null && !('board' in e)));
    assert.equal(first.state.phase, 'asking');
    assert.equal(first.state.count, 0);
    const second = game.submit('Cheesecake please');
    assert.equal(second.state.phase, 'gameOver');
    assert.equal(second.events.find((e) => e.type === 'gameOver').reason, 'ejected');
    const out = second.events.find((e) => e.type === 'say' && e.kind === 'cheesecakeEject');
    assert.match(out.text, /Cheesecake please/);
  }
});

test('data: every level of the cheesecake rant names the same real cheeses, so the clues are always valid', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const game = new Game(bundle, { rng: mulberry32(1) });
  const named = {
    Mascarpone: 'mascarpone', Ricotta: 'ricotta', 'Cream Cheese': 'cream-cheese', 'Creole Cream Cheese': 'creole-cream-cheese',
    'Petit-Suisse': 'petit-suisse', Neufchatel: 'neufchatel', Brocciu: 'brocciu', Mizithra: 'mizithra', Chhena: 'chhena',
    Wensleydale: 'wensleydale', Cheddar: 'cheddar', Stilton: 'stilton', Brunost: 'brunost', Roquefort: 'roquefort',
  };
  for (const [tier, rant] of Object.entries(bundle.lines.cheesecake)) {
    const text = rant.join(' ');
    for (const [spelling, id] of Object.entries(named)) {
      assert.ok(text.includes(spelling), `tier ${tier} never mentions ${spelling}`);
      assert.equal(game.matcher.findExact(spelling)?.id, id, `${spelling} is not the cheese ${id}`);
    }
  }
});

test('data: the cheesecake, blue and vegan jokes count their strikes separately', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const game = new Game(bundle, { rng: mulberry32(2) });
  game.start();
  for (const word of ['cheesecake', 'blue cheese', 'vegan cheese']) {
    const r = game.submit(word);
    assert.equal(r.state.phase, 'asking', `one ${word} is only a warning`);
    assert.equal(r.events.find((e) => e.type === 'petHate').strike, 1);
  }
  assert.equal(game.submit('vegan cheese').events.find((e) => e.type === 'gameOver').reason, 'caged');
});

test('data: no real cheese name or alias is mistaken for a pet-hate word', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const game = new Game(bundle, { rng: mulberry32(5) });
  for (const item of bundle.items) {
    for (const label of [item.name, ...(item.aliases ?? [])]) {
      assert.equal(game.matcher.match(label).status === 'petHate', false, `"${label}" would start a joke`);
    }
  }
  assert.equal(game.matcher.match('Danish Blue').item.id, 'danish-blue');
});

test('data: validation rejects a broken pet-hate block', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const errorsFor = (patch) => validateBundle({ ...bundle, ...patch }, 'cheese-shop').errors.join('\n');
  const withHate = (change, id = 'blue') => ({
    config: { ...bundle.config, petHates: bundle.config.petHates.map((h) => (h.id === id ? { ...h, ...change } : h)) },
  });
  const lines = bundle.lines;
  const withLines = (key, tier, list) => ({ lines: { ...lines, [key]: { ...lines[key], [tier]: list } } });
  const vegan = bundle.config.petHates.find((h) => h.id === 'vegan');

  assert.match(errorsFor(withHate({ words: [] })), /words must be a non-empty list/);
  assert.match(errorsFor(withHate({ words: ['blue', 'cheddar'] })), /name\/alias of item cheddar/);
  assert.match(errorsFor(withHate({ words: ['blue', 'vegan'] })), /word "vegan" is also a word of "blue"/);
  assert.match(errorsFor(withHate({ subtitle: 'X'.repeat(41) })), /max 40/);
  assert.match(errorsFor(withHate({ subtitle: '' })), /subtitle is missing/);
  assert.match(errorsFor(withHate({ ending: 'exploded' })), /ending must be one of/);
  assert.match(errorsFor(withHate({ mood: 'sleepy' })), /mood must be one of/);
  assert.match(errorsFor(withHate({ warn: [] })), /warn must be a non-empty list/);
  assert.match(errorsFor(withHate({ out: undefined })), /out must be a non-empty list/);
  assert.match(errorsFor(withHate({ warn: [{ lines: 'noSuchLines' }] })), /refers to lines "noSuchLines"/);
  assert.match(errorsFor(withHate({ warn: [{ lines: 'petHate', who: 'ghost' }] })), /unknown speaker "ghost"/);
  assert.match(errorsFor(withHate({ warn: [{ lines: 'petHate', pick: 'some' }] })), /unknown pick "some"/);
  assert.match(errorsFor(withHate({ warn: [{ lines: 'veganCell1', who: 'other' }] }, 'vegan')), /needs a drawable title/);
  assert.match(errorsFor({ config: { ...bundle.config, petHates: [vegan, vegan] } }), /used twice/);
  assert.match(errorsFor(withLines('petHate', 2, lines.petHate[2].slice(0, 1))), /petHate\.2 has 1 entries/);
  assert.match(errorsFor(withLines('petHate', 1, ['word '.repeat(60), ...lines.petHate[1].slice(1)])), /rows/);
  assert.match(errorsFor(withLines('petHate', 1, ['Hello {who}.', ...lines.petHate[1].slice(1)])), /unknown placeholder \{who\}/);
  assert.match(errorsFor(withLines('petHateEject', 3, ['Out {item}.', ...lines.petHateEject[3].slice(1)])), /unknown placeholder \{item\}/);
  assert.match(errorsFor({ lines: { ...lines, veganCell1: ['Hello {input}.'] } }), /unknown placeholder \{input\}/);
  assert.match(errorsFor({ lines: { ...lines, petHateEject: ['One.', 'Two.'] } }), /petHateEject has 2 entries \(need 3\+\)/);
  assert.match(errorsFor({ lines: { ...lines, veganAsk: ['Same.', 'Same.'] } }), /"veganAsk" contains duplicates/);
  const { petHateEject, ...withoutEject } = lines;
  assert.ok(petHateEject);
  assert.match(errorsFor({ lines: withoutEject }), /refers to lines "petHateEject", which does not exist/);
  assert.match(errorsFor(withLines('petHate', 4, [...lines.petHate[4].slice(1), 'Nobody expects the dead parrot.'])), /banned phrase "dead parrot"/);
  assert.match(errorsFor({ lines: { ...lines, veganJoin: ['Behold the nudge.'] } }), /banned phrase "nudge"/);
  assert.match(errorsFor(withHate({ words: ['blue', 'cheesecake'] })), /word "cheesecake" is also a word of "blue"/);

  const withBoard = (change) => withHate({ board: { ...vegan.board, ...change } }, 'vegan');
  assert.match(errorsFor(withBoard({ title: '' })), /board\.title must be drawable text/);
  assert.match(errorsFor(withBoard({ title: 'A TITLE THAT IS FAR TOO LONG' })), /board\.title must be drawable text/);
  assert.match(errorsFor(withBoard({ count: 0 })), /board\.count must be a whole number from 1 to 6/);
  assert.match(errorsFor(withBoard({ count: 7 })), /board\.count must be a whole number from 1 to 6/);
  assert.match(errorsFor(withBoard({ ids: [] })), /board\.ids must be a non-empty list/);
  assert.match(errorsFor(withBoard({ ids: [...vegan.board.ids, vegan.board.ids[0]] })), /board\.ids contains duplicates/);
  assert.match(errorsFor(withBoard({ ids: [...vegan.board.ids, 'no-such-cheese'] })), /"no-such-cheese" is not in the catalogue/);
  assert.match(errorsFor(withBoard({ ids: [...vegan.board.ids, 'cheddar'] })), /"cheddar" is not a rare \(tier 3\) item/);
  assert.match(errorsFor(withBoard({ ids: [...vegan.board.ids, 'vacherin-mont-d-or'] })), /"vacherin-mont-d-or" is too long for the board/);
  assert.match(errorsFor(withBoard({ ids: vegan.board.ids.slice(0, 8) })), /needs 10\+ fitting items/);
  assert.match(errorsFor(withHate({ board: 'a notice' }, 'vegan')), /board must be an object/);
});

test('data: no pet-hate warning hints at the second offence, and no ending recalls a warning that was never given', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const hates = [bundle.config, ...bundle.errands].flatMap((scope) =>
    (scope.petHates ?? []).map((hate) => ({ hate, lines: scope.lines ?? bundle.lines })),
  );
  assert.equal(hates.length, 7, 'three in the cheese shop, two in each errand');
  for (const { hate, lines } of hates) {
    for (const [script, re] of [['warn', WARN_THREAT_RE], ['out', OUT_CALLBACK_RE]]) {
      for (const step of hate[script]) {
        for (const text of groupTexts(lines[step.lines])) assert.doesNotMatch(text, re, `${hate.id} ${script}/${step.lines}: "${text}"`);
      }
    }
  }
});

for (const [id, seed] of [['wine', 21], ['bread', 22]]) {
  test(`data: the ${id} shop's rant gives the player real products as clues, then the second offence ends the game`, async () => {
    const { game, def, bundle } = await reachErrand(id, seed);
    const keeper = def.theme.keeper;
    const rant = def.petHates.find((h) => h.ending === 'ejected');
    const first = game.submit(rant.words[0]);
    const spoken = first.events.filter((e) => e.type === 'say' && e.kind === rant.warn[0].lines);
    assert.ok(spoken.length >= 5, `the rant has only ${spoken.length} parts`);
    assert.ok(spoken.every((e) => e.who === 'foe' && e.title === keeper && e.scene === null && !('board' in e)));
    assert.equal(first.state.phase, 'errand');
    assert.equal(first.state.errand.count, 0, 'the offence does not use up a go');

    const text = spoken.map((e) => e.text).join(' ');
    const named = def.items.filter((item) => [item.name, ...(item.aliases ?? [])].some((label) => new RegExp(`\\b${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)));
    assert.ok(named.length >= 6, `the rant names only ${named.length} real ${id} products`);
    assert.ok(game.petHateStrikes.get(rant.id) === 1 && game.petHateStrikes.size === 1);

    const second = game.submit(rant.words[1] ?? rant.words[0]);
    assert.equal(second.state.phase, 'gameOver');
    assert.equal(second.events.find((e) => e.type === 'gameOver').reason, 'ejected');
    const closer = second.events.filter((e) => e.type === 'say').at(-1);
    assert.deepEqual([closer.kind, closer.who, closer.title], ['gameOver', 'foe', keeper], 'the keeper has the last word');
    assert.doesNotMatch(closer.text, /Rindley/);
    assert.ok(bundle.errands.find((e) => e.id === id).petHates.every((h) => h.subtitle.length <= 40));
  });

  test(`data: the ${id} shop's second exhibit pins up a board of its own rare products, then the player joins the first`, async () => {
    const { game, def } = await reachErrand(id, seed + 10);
    const scene = def.petHates.find((h) => h.ending === 'caged');
    const asked = def.items.find((i) => i.tier === 3);
    game.submit(asked.name);
    const first = game.submit(scene.words[0]);
    const inScene = first.events.filter((e) => e.type === 'say' && e.scene);
    assert.ok(inScene.length >= 4, 'the first exhibit speaks');
    assert.ok(inScene.every((e) => /1$/.test(e.scene) && e.board.title === scene.board.title && e.board.names.length === scene.board.count));
    const names = inScene[0].board.names;
    assert.equal(new Set(names).size, names.length);
    const byName = new Map(def.items.map((i) => [i.name, i]));
    for (const name of names) assert.equal(byName.get(name)?.tier, 3, `"${name}" on the board is not a rare ${id} product`);
    assert.ok(!names.includes(asked.name), 'the board skips what has already been asked for');
    assert.ok(inScene.some((e) => e.who === 'other'), 'the other exhibit talks');
    assert.ok(inScene.every((e) => e.board.names.join() === names.join()));
    assert.equal(first.state.phase, 'errand');

    const second = game.submit(scene.words[0]);
    assert.equal(second.events.find((e) => e.type === 'gameOver').reason, 'caged');
    const after = second.events.filter((e) => e.type === 'say' && e.scene);
    assert.ok(after.length >= 3 && after.every((e) => /2$/.test(e.scene) && e.board.names.join() === names.join()));
    assert.deepEqual([after.at(-1).kind, after.at(-1).who, after.at(-1).title], ['gameOver', 'foe', def.theme.keeper]);
  });
}

test('data: the duels, errands and stockroom trip fall every 3 rounds, so the special rounds are evenly spaced', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const special = [
    ...bundle.config.bonus.schedule.map((s) => ({ round: s.round, kind: 'duel' })),
    ...bundle.errands.map((e) => ({ round: e.afterRound, kind: e.id })),
    ...bundle.mazes.map((m) => ({ round: m.afterRound, kind: m.id })),
  ].sort((a, b) => a.round - b.round);
  assert.deepEqual(special, [
    { round: 3, kind: 'duel' },
    { round: 6, kind: 'wine' },
    { round: 9, kind: 'duel' },
    { round: 12, kind: 'stockroom' },
    { round: 15, kind: 'bread' },
    { round: 18, kind: 'duel' },
  ]);
  const gaps = special.slice(1).map((s, i) => s.round - special[i].round);
  assert.ok(gaps.every((g) => g === gaps[0]), `uneven gaps: ${gaps}`);
  assert.equal(bundle.config.rounds.killScreen - special.at(-1).round, 2, 'the last special round comes two rounds before the finale');
});

test('data: validation rejects broken round tiers', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const tiers = bundle.config.rounds.tiers;
  const errorsFor = (nextTiers, lines = bundle.lines) => validateBundle({ ...bundle, lines, config: { ...bundle.config, rounds: { ...bundle.config.rounds, tiers: nextTiers } } }, 'cheese-shop').errors.join('\n');
  const tweak = (i, change) => tiers.map((t, k) => (k === i ? { ...t, ...change } : t));

  assert.match(errorsFor([]), /rounds\.tiers must be a non-empty list/);
  assert.match(errorsFor(tweak(0, { from: 2 })), /from must be 1/);
  assert.match(errorsFor(tweak(1, { from: 1 })), /must come after the previous tier/);
  assert.match(errorsFor(tweak(1, { required: 0 })), /required must be a positive whole number/);
  assert.match(errorsFor(tweak(1, { raise: 'noSuchLines' })), /must name a non-empty list in lines\.json/);
  assert.match(errorsFor(tweak(0, { raise: 'raiseToTen' })), /nothing to raise/);
  assert.match(errorsFor(tiers, { ...bundle.lines, raiseToTen: ['Pay {fee} now.'] }), /unknown placeholder \{fee\}/);
  assert.match(errorsFor(tiers, { ...bundle.lines, raiseToTen: ['word '.repeat(60)] }), /rows/);
  assert.match(errorsFor(tiers, { ...bundle.lines, raiseToTen: ['Same.', 'Same.'] }), /contains duplicates/);
  assert.match(errorsFor(tweak(2, { required: 300 })), /cannot fill 20 rounds/);
});

test('data: a full playthrough visits the wine merchant after round 6, the stockroom after 12 and the bakery after 15', async () => {
  const { bundle } = await validateShop('cheese-shop');
  assert.deepEqual(bundle.errands.map((e) => [e.id, e.afterRound]), [['wine', 6], ['bread', 15]]);
  assert.deepEqual(bundle.mazes.map((m) => [m.id, m.afterRound]), [['stockroom', 12]]);
  const noBluffs = { ...bundle, config: { ...bundle.config, bluff: { ...bundle.config.bluff, chance: 0 } } };
  const cheeseIds = new Set(bundle.items.map((i) => i.id));
  for (const seed of [11, 12]) {
    const game = new Game(noBluffs, { rng: mulberry32(seed) });
    game.start();
    const starts = [];
    const returns = [];
    const mazes = [];
    const excuses = { w: 0, b: 0 };
    const texts = new Set();
    let guard = 0;
    while (game.phase !== 'gameOver' && guard++ < 4000) {
      let result;
      if (game.phase === 'roundWon') result = game.advance();
      else if (game.phase === 'bonus') result = answerRiddle(game, bundle);
      else if (game.phase === 'errand') result = game.submit(nextErrandItem(game, bundle).name);
      else if (game.phase === 'errandWon') result = game.returnFromErrand();
      else if (game.phase === 'maze') result = { events: playMaze(game) };
      else if (game.phase === 'mazeWon') result = game.returnFromMaze();
      else {
        const asked = new Set(game.requested.map((r) => r.id));
        result = game.submit(bundle.items.find((i) => !asked.has(i.id)).name);
      }
      for (const e of result.events) {
        if (e.type === 'errandStart') starts.push([e.id, e.round]);
        if (e.type === 'errandReturn') returns.push(e.id);
        if (e.type === 'mazeStart') mazes.push([e.id, e.round]);
        if (e.type === 'say' && e.kind === 'excuse') {
          assert.ok(!texts.has(e.text), `seed ${seed}: repeated excuse: ${e.text}`);
          texts.add(e.text);
          if (/^[wb]-/.test(e.meta.id)) excuses[e.meta.id[0]] += 1;
        }
      }
    }
    assert.equal(game.phase, 'gameOver', `seed ${seed}: the playthrough should end`);
    assert.equal(game.roundsCleared, 20, 'the stockroom is a side trip and not a round');
    assert.deepEqual(starts, [['wine', 6], ['bread', 15]]);
    assert.deepEqual(returns, ['wine', 'bread']);
    assert.deepEqual(mazes, [['stockroom', 12]]);
    assert.deepEqual(excuses, { w: 4, b: 4 }, 'four excuses, then the fifth go is sold');
    const wine = game.basket.filter((b) => b.how === 'wine');
    const bread = game.basket.filter((b) => b.how === 'bread');
    const stock = game.basket.filter((b) => b.how === 'stockroom');
    assert.deepEqual([wine.length, bread.length, stock.length], [1, 1, 1]);
    assert.deepEqual([wine[0].round, bread[0].round, stock[0].round], [6, 15, 12]);
    assert.equal(bundle.items.find((i) => i.id === stock[0].id).tier, 3, 'the stockroom cheese is a rare one');
    assert.equal(game.basket.length, 23, `seed ${seed}: twenty cheeses, a wine, a loaf and a stockroom cheese`);
    assert.ok(game.requested.every((r) => cheeseIds.has(r.id)), 'the cheese list holds cheeses only');
    assert.equal(new Set(game.requested.map((r) => r.id)).size, game.requested.length, 'no cheese is listed twice');
  }
});

test('data: asking the baker for just "bread" suggests Bloomer, Baguette and Sourdough, and a slip like "boomer" is confirmed', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const bakery = new Errand(bundle.errands.find((e) => e.id === 'bread'), mulberry32(3));
  assert.equal(bakery.suggest(), 'Bloomer, Baguette or Sourdough');
  assert.equal(bakery.matcher.match('bread', bakery.ids).status, 'category');
  const slip = bakery.matcher.match('boomer', bakery.ids);
  assert.equal(slip.status, 'confirm');
  assert.equal(slip.item.name, 'Bloomer');
  bakery.ids.add('bloomer');
  assert.equal(bakery.suggest(), 'Baguette, Sourdough or Ciabatta');
});

test('data: validation rejects broken stockroom maze data', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const [stock] = bundle.mazes;
  const errorsFor = (maze, extra = {}) => validateBundle({ ...bundle, ...extra, mazes: [maze] }, 'cheese-shop').errors.join('\n');
  const patch = (change) => errorsFor({ ...stock, ...change });
  const withLines = (name, list) => patch({ lines: { ...stock.lines, [name]: list } });

  assert.match(validateBundle({ ...bundle, mazes: [stock, stock] }, 'cheese-shop').errors.join('\n'), /id is used by another errand or maze file/);
  assert.match(patch({ id: 'bread' }), /id is used by another errand or maze file/);
  assert.match(patch({ id: 'sold' }), /clashes with a basket label/);
  assert.match(patch({ afterRound: 20 }), /final round/);
  assert.match(patch({ afterRound: 3 }), /fall in the same round/);
  assert.match(patch({ afterRound: 6 }), /fall in the same round/);
  assert.match(patch({ theme: { ...stock.theme, place: 'The Stockroom' } }), /theme\.place must be upper case/);
  assert.match(patch({ theme: { ...stock.theme, label: 'A VERY LONG LABEL' } }), /theme\.label is \d+ chars \(max 12\)/);
  assert.match(patch({ maze: { ...stock.maze, cols: 40 } }), /maze\.cols must be a whole number from 8 to 20/);
  assert.match(patch({ run: { ...stock.run, lives: 0 } }), /run\.lives must be a whole number from 1 to 9/);
  assert.match(patch({ run: { ...stock.run, mice: 20 } }), /run\.mice must be a whole number/);
  assert.match(patch({ prize: { ids: stock.prize.ids.slice(0, 3) } }), /prize\.ids needs 6\+ cheese ids/);
  assert.match(patch({ prize: { ids: [...stock.prize.ids.slice(1), 'cheddar'] } }), /"cheddar" is tier 1; prizes must be rare/);
  assert.match(patch({ prize: { ids: [...stock.prize.ids.slice(1), 'no-such-cheese'] } }), /"no-such-cheese" is not a cheese/);
  assert.match(patch({ prize: { ids: [...stock.prize.ids, stock.prize.ids[0]] } }), /lists a cheese twice/);

  const { send, ...withoutSend } = stock.lines;
  assert.match(patch({ lines: withoutSend }), /"send" is missing/);
  assert.match(withLines('send', send.slice(0, 3)), /"send" has 3 entries \(need exactly 4\)/);
  assert.match(withLines('won', ['You carried the cheese home.', ...stock.lines.won.slice(1)]), /lacks \{item\}/);
  assert.match(withLines('caught', ['word '.repeat(12), ...stock.lines.caught.slice(1)]), /max 38/);
  assert.match(withLines('back', ['The merchant is on the phone to the dead parrot.', ...stock.lines.back.slice(1)]), /banned phrase "dead parrot"/);
  assert.match(withLines('back', ['The {colour} door swings shut.', ...stock.lines.back.slice(1)]), /unknown placeholder \{colour\}/);
  assert.match(withLines('back', [stock.lines.back[1], stock.lines.back[1], ...stock.lines.back.slice(2)]), /contains duplicates/);

  const noScoring = { config: { ...bundle.config, scoring: { ...bundle.config.scoring, crumbPoints: undefined } } };
  assert.match(errorsFor(stock, noScoring), /scoring\.crumbPoints must be a whole number/);
});

test('data: validation rejects broken errand data', async () => {
  const { bundle } = await validateShop('cheese-shop');
  const [wine, bread] = bundle.errands;
  const errorsFor = (errand) => validateBundle({ ...bundle, errands: [errand, bread] }, 'cheese-shop').errors.join('\n');
  const patch = (change) => errorsFor({ ...wine, ...change });
  const withExcuse = (change) => patch({ excuses: wine.excuses.map((e, i) => (i === 0 ? { ...e, ...change } : e)) });
  const withItem = (change) => patch({ items: wine.items.map((it, i) => (i === 0 ? { ...it, ...change } : it)) });

  assert.match(validateBundle({ ...bundle, errands: [wine, wine] }, 'cheese-shop').errors.join('\n'), /id is used by another errand file/);
  assert.match(patch({ afterRound: 20 }), /final round/);
  assert.match(patch({ id: 'sold' }), /clashes with a basket label/);
  assert.match(patch({ items: wine.items.slice(0, 30) }), /need 60\+/);
  assert.match(withItem({ id: 'cheddar' }), /is also a cheese id/);
  assert.match(withItem({ name: 'Cheddar' }), /name\/alias of cheese cheddar/);
  assert.match(withItem({ aliases: ['blue cheese'] }), /category or forbidden word/);
  assert.match(patch({ theme: { ...wine.theme, keeper: 'Mr Wineley' } }), /theme\.keeper must be upper case/);
  assert.match(patch({ theme: { ...wine.theme, label: 'A VERY LONG LABEL' } }), /theme\.label is \d+ chars \(max 12\)/);
  assert.match(withExcuse({ text: bundle.excuses[0].text }), /repeats another excuse's wording/);
  assert.match(withExcuse({ premise: bundle.excuses[0].premise }), /is used twice/);
  assert.match(withExcuse({ id: bundle.excuses[0].id }), /duplicate id/);
  assert.match(withExcuse({ text: 'The merchant is on the phone to the dead parrot about {item}.' }), /banned phrase "dead parrot"/);
  assert.match(withExcuse({ text: 'The merchant says {colour} is not a thing he does, today or ever.' }), /unknown placeholder \{colour\}/);
  assert.match(patch({ excuses: wine.excuses.slice(0, 10) }), /need 32\+/);
  assert.match(patch({ examples: ['merlot'] }), /examples: need 3\+ item ids/);
  assert.match(patch({ examples: ['merlot', 'malbec', 'nope'] }), /examples: "nope" is not an item id/);
  assert.match(patch({ lines: { ...wine.lines, category: ['{input} is a family.', ...wine.lines.category.slice(1)] } }), /lacks \{examples\}/);

  const { send, ...withoutSend } = wine.lines;
  assert.ok(send);
  assert.match(patch({ lines: withoutSend }), /"send" is missing/);
  assert.match(patch({ lines: { ...wine.lines, send: send.slice(0, 3) } }), /"send" has 3 entries \(need exactly 4\)/);
  assert.match(patch({ lines: { ...wine.lines, repeat: ['You asked for that already.', ...wine.lines.repeat.slice(1)] } }), /lacks \{item\}/);
  assert.match(patch({ lines: { ...wine.lines, ask: ['word '.repeat(20), ...wine.lines.ask.slice(1)] } }), /max 56/);

  const hateIds = wine.petHates.map((h) => h.id);
  const withHate = (id, change) => patch({ petHates: wine.petHates.map((h) => (h.id === id ? { ...h, ...change } : h)) });
  const withLine = (key, text) => patch({ lines: { ...wine.lines, [key]: [text, ...wine.lines[key].slice(1)] } });
  const [rant, scene] = hateIds;
  assert.equal(hateIds.length, 2);
  assert.match(withHate(rant, { words: ['wine'] }), /word "wine" is also a category word/);
  assert.match(withHate(rant, { words: ['blue'] }), /word "blue" is also a forbidden word elsewhere/);
  assert.match(withHate(rant, { words: [wine.petHates[1].words[0]] }), /is also a word of/);
  assert.match(withHate(rant, { words: ['merlot'] }), /name\/alias of item/);
  assert.match(withHate(rant, { id: 'blue' }), /id "blue" is used twice/);
  assert.match(patch({ petHates: [wine.petHates[0], { ...wine.petHates[1], id: rant }] }), /is used twice/);
  assert.match(withHate(scene, { warn: wine.petHates[1].warn.map((s, i) => (i === 2 ? { ...s, scene: 'nowhere' } : s)) }), /unknown scene "nowhere"/);
  assert.match(withHate(scene, { board: { ...wine.petHates[1].board, ids: ['no-such-wine'] } }), /"no-such-wine" is not in the catalogue/);
  assert.match(withHate(rant, { warn: [{ lines: 'noSuchLines' }] }), /refers to lines "noSuchLines"/);
  assert.match(withLine('boxedWine', 'Next time, sir, I shall have to ask you to leave.'), /gives away or recalls a warning \(Next time\)/);
  assert.match(withLine('boxedWine', 'Consider this a warning, sir.'), /gives away or recalls a warning \(warning\)/);
  assert.match(withLine('boxedWineEject', 'I warned you, {input}, and that is that.'), /recalls a warning \(I warned\)/);
  const { gameOver, ...noCloser } = wine.lines;
  assert.ok(gameOver);
  assert.match(patch({ lines: noCloser }), /"gameOver" is missing/);
  assert.match(patch({ lines: { ...wine.lines, gameOver: wine.lines.gameOver.slice(0, 2) } }), /"gameOver" has 2 entries/);

  const [red, white] = wine.rants;
  assert.equal(wine.rants.length, 2);
  const withRant = (id, change) => patch({ rants: wine.rants.map((r) => (r.id === id ? { ...r, ...change } : r)) });
  const withRantLine = (key, entries) => patch({ lines: { ...wine.lines, [key]: entries } });
  assert.match(withRant(red.id, { words: ['red wine', 'reds'] }), /needs 3\+ words/);
  assert.match(withRant(red.id, { words: [...red.words, 'merlot'] }), /name\/alias of item/);
  assert.match(withRant(red.id, { words: [...red.words, 'wine'] }), /is also a plain category/);
  assert.match(withRant(red.id, { words: [...red.words, white.words[0]] }), /is also a word of rant (red|white)-wine/);
  assert.match(withRant(red.id, { words: [...red.words, 'blue'] }), /cheese or a cheese pet hate/);
  assert.match(withRant(red.id, { id: white.id }), /duplicate id/);
  assert.match(withRant(red.id, { lines: 'noSuchRant' }), /"noSuchRant" is missing/);
  assert.match(withRantLine(red.lines, wine.lines[red.lines].slice(0, 4)), /has 4 entries \(need 5\+\)/);
  assert.match(withRantLine(red.again, wine.lines[red.again].slice(0, 3)), /has 3 entries \(need 4\+\)/);
  assert.match(withRantLine(white.lines, ['Caf\u00e9 au lait, sir? Name a white wine.', ...wine.lines[white.lines].slice(1)]), /must be plain ASCII/);
  assert.match(withRantLine(white.lines, ['word '.repeat(60), ...wine.lines[white.lines].slice(1)]), /rows \(the box holds 6\)/);
  assert.match(withRantLine(white.again, ['Name one, or I shall have you thrown out.', ...wine.lines[white.again].slice(1)]), /must not mention warnings or ejection/);
  assert.match(withRantLine(white.again, ['Name one, or consider this a warning.', ...wine.lines[white.again].slice(1)]), /must not mention warnings or ejection/);
});

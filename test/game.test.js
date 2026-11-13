import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Game, Phase } from '../src/core/game.js';
import { cheesecakeHateConfig, makeBundle, makeExcuses, petHateConfig, seeded, veganHateConfig } from './fixtures.js';

function newGame(overrides = {}, seed = 1) {
  const bundle = makeBundle(overrides);
  const game = new Game(bundle, { rng: seeded(seed) });
  game.start();
  return game;
}

const names = (game, tiers = [2, 3]) =>
  game.bundle.items.filter((i) => tiers.includes(i.tier) && !['casu-marzu', 'stinking-bishop'].includes(i.id)).map((i) => i.name);

const eventsOf = (result, type) => result.events.filter((e) => e.type === type);
const said = (result, kind) => result.events.filter((e) => e.type === 'say' && e.kind === kind);

describe('Game start and rounds', () => {
  test('start greets the player, announces round 1 needing 5 cheeses', () => {
    const bundle = makeBundle();
    const game = new Game(bundle, { rng: seeded(1) });
    const r = game.start();
    assert.ok(said(r, 'greeting').length === 1);
    assert.ok(said(r, 'roundIntro')[0].text.includes('round 1 needs 5'));
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.required, 5);
  });

  test('rounds require 5, 10, 15 ... valid cheeses', () => {
    const game = newGame();
    const pool = names(game, [1, 2, 3]);
    let used = 0;
    for (const expected of [5, 10, 15]) {
      assert.equal(game.required, expected);
      for (let i = 0; i < expected - 1; i++) {
        const r = game.submit(pool[used++]);
        assert.equal(r.state.phase, Phase.ASKING, `still asking after ${i + 1}/${expected}`);
        assert.equal(r.state.count, i + 1);
      }
      const last = game.submit(pool[used++]);
      assert.equal(last.state.phase, Phase.ROUND_WON);
      assert.ok(eventsOf(last, 'roundWon').length === 1);
      game.advance();
    }
    assert.equal(game.round, 4);
    assert.equal(game.required, 20);
  });

  describe('round tiers', () => {
    const tierConfig = () => ({
      config: { rounds: { tiers: [{ from: 1, required: 2 }, { from: 3, required: 3 }, { from: 5, required: 4, raise: 'raiseUp' }] } },
      lines: { ...makeBundle().lines, raiseUp: ['Raise {round}: {required} not {before}.', 'Second raise line.'] },
    });
    const playRound = (game, pool) => {
      const need = game.required;
      let last;
      for (let i = 0; i < need; i++) last = game.submit(pool.shift());
      assert.equal(last.state.phase, Phase.ROUND_WON);
      return game.advance();
    };

    test('required counts follow the tiers, and the legacy start/step form still works', () => {
      const game = newGame(tierConfig());
      assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map((r) => game.requiredFor(r)), [2, 2, 3, 3, 4, 4, 4]);
      assert.equal(game.cumulativeRequired(5), 2 + 2 + 3 + 3 + 4);
      assert.deepEqual([1, 2, 3].map((r) => newGame().requiredFor(r)), [5, 10, 15]);
    });

    test('a tier with "raise" makes the shopkeeper announce it where the tier starts, and nowhere else', () => {
      const game = newGame(tierConfig());
      const pool = names(game, [1, 2, 3]);
      const raises = [];
      for (let round = 1; round <= 6; round++) {
        const lines = said(playRound(game, pool), 'roundRaise').map((e) => e.text);
        if (lines.length) raises.push([game.round, lines]);
      }
      assert.deepEqual(raises, [[5, ['Raise 5: 4 not 3.', 'Second raise line.']]]);
    });

    test('the raise comes before the round intro, which shows the new total', () => {
      const game = newGame(tierConfig());
      const pool = names(game, [1, 2, 3]);
      let result;
      for (let round = 1; round <= 4; round++) result = playRound(game, pool);
      const kinds = result.events.filter((e) => e.type === 'say').map((e) => e.kind);
      assert.deepEqual(kinds.slice(0, 3), ['roundRaise', 'roundRaise', 'roundIntro']);
      assert.equal(result.state.required, 4);
      assert.ok(said(result, 'roundIntro')[0].text.includes('round 5 needs 4'));
    });
  });

  test('ENTER in the round-won phase advances to the next round', () => {
    const game = newGame();
    names(game).slice(0, 5).forEach((n) => game.submit(n));
    assert.equal(game.phase, Phase.ROUND_WON);
    const r = game.submit('');
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.round, 2);
    assert.ok(said(r, 'roundIntro')[0].text.includes('round 2 needs 10'));
  });

  test('every non-final request gets an excuse; the final one is sold', () => {
    const game = newGame();
    const list = names(game);
    for (let i = 0; i < 4; i++) assert.equal(said(game.submit(list[i]), 'excuse').length, 1);
    const last = game.submit(list[4]);
    assert.equal(said(last, 'excuse').length, 0);
    assert.equal(said(last, 'sold').length, 1);
  });
});

describe('No repeats and input handling', () => {
  test('a requested cheese cannot be requested again and the attempt does not count', () => {
    const game = newGame();
    game.submit('Cheddar');
    const r = game.submit('cheddar');
    assert.equal(said(r, 'repeat').length, 1);
    assert.equal(r.state.count, 1);
    assert.equal(r.state.requested.length, 1);
  });

  test('aliases and typo-confirmed spellings count as the same cheese', () => {
    const game = newGame();
    game.submit('Parmesan');
    assert.equal(said(game.submit('Parmigiano-Reggiano'), 'repeat').length, 1);
    game.submit('Mozzarella');
    const typo = game.submit('Mozarrella');
    assert.equal(said(typo, 'repeat').length, 1, 'typo of an already-requested cheese is a repeat, not a new request');
    assert.equal(game.count, 2);
  });

  test('the no-repeat memory persists across rounds', () => {
    const game = newGame();
    const list = names(game);
    list.slice(0, 5).forEach((n) => game.submit(n));
    game.advance();
    const r = game.submit(list[0]);
    assert.equal(said(r, 'repeat').length, 1);
    assert.equal(r.state.count, 0);
  });

  test('unknown names and categories do not consume the turn', () => {
    const game = newGame();
    let r = game.submit('Flarbleknock');
    assert.equal(said(r, 'unknown').length, 1);
    assert.equal(r.state.count, 0);
    r = game.submit('blue cheese');
    assert.equal(said(r, 'category').length, 1);
    assert.equal(r.state.count, 0);
    assert.equal(game.submit('   ').events.length, 0);
    assert.equal(game.count, 0);
  });

  test('close spelling asks for confirmation; yes counts it, no does not', () => {
    const game = newGame();
    let r = game.submit('Mozarrella');
    assert.equal(r.state.phase, Phase.CONFIRM);
    assert.equal(r.state.pendingSuggestion, 'Mozzarella');
    assert.equal(r.state.count, 0, 'not counted yet');
    r = game.submit('n');
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.count, 0);
    assert.equal(said(r, 'confirmNo').length, 1);

    game.submit('Mozarrella');
    r = game.submit('yes');
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.count, 1);
    assert.deepEqual(r.state.requested.map((x) => x.name), ['Mozzarella']);
  });

  test('gibberish during a confirmation re-asks instead of guessing', () => {
    const game = newGame();
    game.submit('Mozarrella');
    const r = game.submit('maybe');
    assert.equal(r.state.phase, Phase.CONFIRM);
    assert.equal(said(r, 'confirm').length, 1);
  });

  test('answerConfirm works for button-driven UIs', () => {
    const game = newGame();
    game.submit('Mozarrella');
    assert.equal(game.answerConfirm(true).state.count, 1);
  });

  test('echoed input is truncated so it cannot overflow the dialogue box', () => {
    const game = newGame();
    const r = game.submit('x'.repeat(200));
    assert.ok(said(r, 'unknown')[0].text.length < 60);
  });

  test('the player can walk out of the shop', () => {
    const game = newGame();
    game.submit('Cheddar');
    const r = game.submit('give up');
    assert.equal(r.state.phase, Phase.GAME_OVER);
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'walkout');
    assert.equal(game.submit('Brie').events.length, 0);
  });
});

describe('Scoring and sales', () => {
  const play = (game, list) => list.map((n) => game.submit(n));

  test('saving a popular cheese for last earns the biggest bonus', () => {
    const popular = newGame();
    play(popular, ['Wensleydale', 'Red Leicester', 'Halloumi', 'Gorgonzola', 'Cheddar']);
    assert.equal(popular.score, 100 + 300);
    assert.equal(popular.round, 1);

    const obscure = newGame();
    play(obscure, ['Cheddar', 'Mozzarella', 'Stilton', 'Brie', 'Vacherin Mont d\'Or']);
    assert.equal(obscure.score, 100 + 50);

    const common = newGame();
    play(common, ['Cheddar', 'Mozzarella', 'Stilton', 'Brie', 'Wensleydale']);
    assert.equal(common.score, 100 + 150);
  });

  test('sold line matches the popularity tier and round-won event carries the points', () => {
    const game = newGame();
    const results = ['Wensleydale', 'Red Leicester', 'Halloumi', 'Gorgonzola', 'Cheddar'].map((n) => game.submit(n));
    const last = results[4];
    assert.ok(said(last, 'sold')[0].text.startsWith('sold1'));
    const won = eventsOf(last, 'roundWon')[0];
    assert.equal(won.points, 400);
    assert.equal(won.bonus, 300);
    assert.equal(won.item, 'Cheddar');
  });

  test('scores accumulate across rounds with round-scaled base points', () => {
    const game = newGame();
    const list = names(game);
    list.slice(0, 5).forEach((n) => game.submit(n)); // synthetic tier 2/3 or real tier 2
    const afterRound1 = game.score;
    assert.ok(afterRound1 >= 150);
    game.advance();
    list.slice(5, 15).forEach((n) => game.submit(n));
    assert.ok(game.score >= afterRound1 + 200 + 50);
    assert.equal(game.roundsCleared, 2);
  });

  test('visible requested list records each cheese with its round', () => {
    const game = newGame();
    game.submit('Cheddar');
    game.submit('Brie');
    const { requested } = game.snapshot();
    assert.deepEqual(requested.map((r) => [r.name, r.round]), [['Cheddar', 1], ['Brie', 1]]);
  });

  test('repeat penalty, when configured, never drops the score below zero', () => {
    const game = newGame({ config: { scoring: { roundPoints: 100, tierBonus: {}, bluffBonus: 0, repeatPenalty: 10 } } });
    game.submit('Cheddar');
    game.submit('Cheddar');
    assert.equal(game.score, 0);
  });
});

describe('Basket', () => {
  const bluffy = { config: { bluff: { chance: 1, minGap: 0, maxPerRound: 1, minRequestIndex: 1 } } };

  /** Plays rounds 1..upTo with plain requests (no bluffs) and returns the names asked for. */
  function clearRounds(game, upTo) {
    const list = names(game);
    let i = 0;
    for (let round = 1; round <= upTo; round++) {
      for (let k = 0; k < game.required; k++) game.submit(list[i++]);
      if (round < upTo) game.advance();
    }
    return list.slice(0, i);
  }

  test('starts empty', () => {
    const game = newGame();
    assert.deepEqual(game.snapshot().basket, []);
  });

  test('the cheese sold at the end of a round goes in the basket; the refused ones do not', () => {
    const game = newGame();
    const list = names(game);
    for (const n of list.slice(0, 4)) {
      const r = game.submit(n);
      assert.equal(eventsOf(r, 'bought').length, 0);
      assert.deepEqual(r.state.basket, []);
    }
    const last = game.submit(list[4]);
    const [bought] = eventsOf(last, 'bought');
    assert.equal(eventsOf(last, 'bought').length, 1);
    assert.equal(bought.name, list[4]);
    assert.equal(bought.how, 'sold');
    assert.equal(bought.count, 1);
    assert.deepEqual(last.state.basket.map((b) => [b.name, b.how, b.round]), [[list[4], 'sold', 1]]);
  });

  test('a monger who runs out of excuses and gives up still sells into the basket', () => {
    const game = newGame({ excuses: [], excuseParts: null });
    const r = game.submit('Cheddar');
    assert.equal(eventsOf(r, 'roundWon')[0].how, 'giveUp');
    assert.deepEqual(r.state.basket.map((b) => [b.name, b.tier, b.how]), [['Cheddar', 1, 'sold']]);
  });

  test('each cleared round adds one cheese, and none is ever bought twice', () => {
    const game = newGame();
    const asked = clearRounds(game, 3);
    const { basket } = game.snapshot();
    assert.deepEqual(basket.map((b) => b.round), [1, 2, 3]);
    assert.deepEqual(basket.map((b) => b.name), [asked[4], asked[14], asked[29]]);
    assert.equal(new Set(basket.map((b) => b.id)).size, 3);
    for (const b of basket) assert.ok(game.requestedIds.has(b.id), 'a bought cheese counts as asked for');
  });

  test('the sale event comes before the round-won event so the UI can flash the basket first', () => {
    const game = newGame();
    const list = names(game);
    let last;
    for (const n of list.slice(0, 5)) last = game.submit(n);
    const types = last.events.map((e) => e.type);
    assert.ok(types.indexOf('bought') < types.indexOf('roundWon'));
  });

  test('the snapshot is a copy: editing it cannot touch the real basket', () => {
    const game = newGame();
    clearRounds(game, 1);
    const snap = game.snapshot();
    snap.basket[0].name = 'Tampered';
    snap.basket.push({ id: 'x' });
    assert.equal(game.basket.length, 1);
    assert.notEqual(game.basket[0].name, 'Tampered');
  });

  test('buying a real cheese from a bluff offer puts it in the basket', () => {
    for (let seed = 1; seed < 60; seed++) {
      const game = newGame(bluffy, seed);
      const r = game.submit('Wensleydale');
      const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
      if (!offer.real) continue;
      const res = game.answerBluff('real');
      const [bought] = eventsOf(res, 'bought');
      assert.equal(bought.how, 'bluff');
      assert.equal(bought.id, offer.cheeseId);
      assert.deepEqual(res.state.basket.map((b) => [b.id, b.how, b.round]), [[offer.cheeseId, 'bluff', 1]]);
      return;
    }
    assert.fail('no real offer encountered');
  });

  test('spotting an invented cheese wins the round but buys nothing', () => {
    for (let seed = 1; seed < 60; seed++) {
      const game = newGame(bluffy, seed);
      const r = game.submit('Wensleydale');
      const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
      if (offer.real) continue;
      const res = game.answerBluff('invented');
      assert.equal(eventsOf(res, 'roundWon')[0].how, 'bluff');
      assert.equal(eventsOf(res, 'bought').length, 0);
      assert.deepEqual(res.state.basket, []);
      return;
    }
    assert.fail('no fictional offer encountered');
  });

  test('a lost bluff gives the shop nothing to sell: the basket keeps only earlier purchases', () => {
    const game = newGame({ config: { bluff: { chance: 0 } } });
    clearRounds(game, 1);
    game.advance();
    game.bluffs.config = { chance: 1, minGap: 0, maxPerRound: 1, minRequestIndex: 1 };
    const r = game.submit(names(game)[5]);
    assert.equal(r.state.phase, Phase.BLUFF);
    const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
    const res = game.answerBluff(offer.real ? 'invented' : 'real');
    assert.equal(res.state.phase, Phase.GAME_OVER);
    assert.equal(eventsOf(res, 'bought').length, 0);
    assert.equal(res.state.basket.length, 1);
    assert.equal(eventsOf(res, 'gameOver')[0].bought, 1);
  });

  test('the game-over event reports how many cheeses were bought', () => {
    const game = newGame();
    clearRounds(game, 2);
    game.advance();
    const over = eventsOf(game.quit(), 'gameOver')[0];
    assert.equal(over.bought, 2);
  });

  test('a new game starts with an empty basket', () => {
    const game = newGame();
    clearRounds(game, 2);
    game.reset();
    assert.deepEqual(game.snapshot().basket, []);
  });
});

describe('Excuses in play', () => {
  test('excuses never repeat across several rounds', () => {
    const game = newGame({ config: { bluff: { chance: 0 } } }, 21);
    const list = game.bundle.items.map((i) => i.name).filter((n) => !/Casu|Stinking/.test(n));
    const texts = [];
    let i = 0;
    for (let round = 1; round <= 3; round++) {
      for (let k = 0; k < round * 5; k++) {
        const r = game.submit(list[i++]);
        texts.push(...said(r, 'excuse').map((e) => e.text));
      }
      game.advance();
    }
    assert.equal(texts.length, 4 + 9 + 14);
    assert.equal(new Set(texts).size, texts.length);
  });

  test('excuses escalate in level through a round', () => {
    const game = newGame({ excuses: makeExcuses(80).filter((e) => !e.itemIds) }, 5);
    const list = names(game);
    const levels = list.slice(0, 4).map((n) => said(game.submit(n), 'excuse')[0].meta.level);
    assert.deepEqual(levels, [1, 2, 2, 3]);
  });

  describe('escalation across the whole game', () => {
    const ramp = {
      config: {
        rounds: { start: 5, step: 5, killScreen: 10 },
        excuses: { levelThresholds: [0.2, 0.4, 0.6], withinRoundWeight: 0.3, itemSpecificChance: 1 },
        bluff: { chance: 0 },
      },
    };
    const tiers = (prefix) => ({ 1: [`${prefix}1`], 2: [`${prefix}2`], 3: [`${prefix}3`], 4: [`${prefix}4`] });

    test('the level at the start of each round never drops as the game goes on', () => {
      const game = newGame(ramp);
      const levels = [];
      for (let round = 1; round <= 10; round++) {
        game.round = round;
        game.count = 1;
        levels.push(game.level);
      }
      assert.equal(levels[0], 1);
      assert.equal(levels[9], 4);
      assert.deepEqual(levels, [...levels].sort((a, b) => a - b));
    });

    test('a late round starts bleak: the first excuse and the next prompt come from the top tier', () => {
      const lines = { ...makeBundle().lines, ask: tiers('ask') };
      const bleakBank = makeExcuses(40).filter((e) => !e.itemIds).map((e) => ({ ...e, level: 4 }));
      const game = newGame({ ...ramp, lines, excuses: bleakBank });
      game.round = 10;
      const r = game.submit(names(game)[0]);
      assert.equal(said(r, 'excuse')[0].meta.level, 4);
      assert.equal(r.events.find((e) => e.type === 'prompt' && e.kind === 'ask').text, 'ask4');
    });

    test('the snapshot reports the level', () => {
      const game = newGame(ramp);
      assert.equal(game.snapshot().level, 1);
      game.round = 10;
      game.count = 1;
      assert.equal(game.snapshot().level, 4);
    });

    test('sales switch to the bleaker lines at the top level, by popularity tier, when the shop has them', () => {
      const soldDark = { 1: ['dark one {item}'], 2: ['dark two {item}'], 3: ['dark three {item}'] };
      const game = newGame({ ...ramp, lines: { ...makeBundle().lines, soldDark } });
      game.round = 10;
      game.count = game.required - 1;
      const pick = game.bundle.items.find((i) => i.tier === 2 && !game.requestedIds.has(i.id));
      const sold = said(game.submit(pick.name), 'sold')[0];
      assert.equal(sold.text, `dark two ${pick.name}`);
    });

    test('early sales and shops without soldDark keep the ordinary lines', () => {
      const soldDark = { 1: ['dark one {item}'], 2: ['dark two {item}'], 3: ['dark three {item}'] };
      const early = newGame({ ...ramp, lines: { ...makeBundle().lines, soldDark } });
      early.count = early.required - 1;
      const a = early.bundle.items.find((i) => i.tier === 2);
      assert.match(said(early.submit(a.name), 'sold')[0].text, /^sold2/);

      const plain = newGame(ramp);
      plain.round = 10;
      plain.count = plain.required - 1;
      const b = plain.bundle.items.find((i) => i.tier === 2);
      assert.match(said(plain.submit(b.name), 'sold')[0].text, /^sold2/);
    });
  });

  test('when the excuse bank and generator run dry the monger gives up and sells', () => {
    const game = newGame({ excuses: [], excuseParts: null });
    const r = game.submit('Cheddar');
    assert.equal(said(r, 'sold').length, 1);
    assert.equal(eventsOf(r, 'roundWon')[0].how, 'giveUp');
    assert.equal(r.state.phase, Phase.ROUND_WON);
    assert.equal(game.score, 100 + 300);
  });
});

describe('Bluff challenges', () => {
  const bluffy = { config: { bluff: { chance: 1, minGap: 0, maxPerRound: 1, minRequestIndex: 1 } } };

  function reachBluff(seed = 3) {
    const game = newGame(bluffy, seed);
    const r = game.submit('Wensleydale');
    assert.equal(r.state.phase, Phase.BLUFF);
    return { game, r };
  }

  test('the monger interrupts with an offer and a prompt, without revealing the answer', () => {
    const { r } = reachBluff();
    const offer = eventsOf(r, 'offer')[0];
    assert.ok(offer.name && offer.text);
    assert.equal('real' in offer, false);
    assert.ok(said(r, 'bluffIntro').length === 1);
    assert.equal(eventsOf(r, 'prompt').at(-1).kind, 'bluff');
  });

  test('correct judgement wins the round, scores and reveals the explanation', () => {
    const { game, r } = reachBluff();
    const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
    const res = game.answerBluff(offer.real ? 'real' : 'invented');
    const reveal = eventsOf(res, 'reveal')[0];
    assert.equal(reveal.correct, true);
    assert.equal(reveal.explanation, offer.explanation);
    assert.equal(res.state.phase, Phase.ROUND_WON);
    assert.equal(res.state.score, 100 + 150);
    assert.equal(eventsOf(res, 'roundWon')[0].how, 'bluff');
    assert.equal(game.roundsCleared, 1);
    assert.equal(game.advance().state.round, 2);
  });

  test('incorrect judgement loses the game', () => {
    const { game, r } = reachBluff();
    const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
    const res = game.answerBluff(offer.real ? 'invented' : 'real');
    assert.equal(eventsOf(res, 'reveal')[0].correct, false);
    assert.equal(res.state.phase, Phase.GAME_OVER);
    assert.equal(eventsOf(res, 'gameOver')[0].reason, 'bluff');
    assert.equal(res.state.score, 0);
  });

  test('typed answers work and unknown text re-prompts', () => {
    const { game, r } = reachBluff();
    const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
    assert.equal(game.submit('banana').state.phase, Phase.BLUFF);
    const res = game.submit(offer.real ? 'yes' : 'no');
    assert.equal(res.state.phase, Phase.ROUND_WON);
  });

  // the offer is "buy it?": yes buys the cheese, no turns it down, so the realness only decides who was right
  function offerWhere(real) {
    for (let seed = 1; seed < 80; seed++) {
      const game = newGame(bluffy, seed);
      const r = game.submit('Wensleydale');
      if (game.bundle.offers.find((o) => o.id === r.state.offer.id).real === real) return game;
    }
    return assert.fail(`no ${real ? 'real' : 'invented'} offer encountered`);
  }

  const outcomes = [
    { real: true, answer: 'yes', won: true, line: 'bluffBuy', other: ['bluffSpot', 'bluffRefused', 'bluffDuped'] },
    { real: false, answer: 'no', won: true, line: 'bluffSpot', other: ['bluffBuy', 'bluffRefused', 'bluffDuped'] },
    { real: true, answer: 'no', won: false, line: 'bluffRefused', other: ['bluffBuy', 'bluffSpot', 'bluffDuped'] },
    { real: false, answer: 'yes', won: false, line: 'bluffDuped', other: ['bluffBuy', 'bluffSpot', 'bluffRefused'] },
  ];
  for (const o of outcomes) {
    test(`saying ${o.answer.toUpperCase()} to a ${o.real ? 'real' : 'invented'} cheese ${o.won ? 'wins the round' : 'rants and ends the game'}`, () => {
      const game = offerWhere(o.real);
      const res = game.submit(o.answer);
      const reveal = eventsOf(res, 'reveal')[0];
      assert.equal(reveal.correct, o.won);
      assert.equal(res.state.phase, o.won ? Phase.ROUND_WON : Phase.GAME_OVER);
      assert.equal(said(res, o.line).length, 1);
      assert.ok(said(res, o.line)[0].text.includes(reveal.name));
      for (const kind of o.other) assert.equal(said(res, kind).length, 0, `${kind} is not said`);
      assert.equal(said(res, 'bluffRant').length, o.won ? 0 : 1, 'only a mistake earns the rant about not knowing cheese');
    });
  }

  test('the rant comes after the reaction and before the game-over line', () => {
    const res = offerWhere(true).submit('no');
    const kinds = res.events.map((e) => e.kind ?? e.type);
    assert.ok(kinds.indexOf('bluffRefused') < kinds.indexOf('bluffRant'));
    assert.ok(kinds.indexOf('bluffRant') < kinds.indexOf('gameOver'));
  });

  test('yes and no come in many natural spellings, and the old real/invented words still work', () => {
    for (const word of ['Yes', 'y', 'yeah', 'buy it', "I'll take it", 'please', 'real', 'REAL', 'exists']) {
      const game = offerWhere(true);
      assert.equal(game.submit(word).state.phase, Phase.ROUND_WON, `"${word}" buys a real cheese`);
    }
    for (const word of ['No', 'n', 'nope', 'no thanks', 'pass', "I'll pass", 'invented', 'fake']) {
      const game = offerWhere(false);
      assert.equal(game.submit(word).state.phase, Phase.ROUND_WON, `"${word}" declines an invented cheese`);
    }
  });

  test('buying a real cheese adds it to the requested list so it cannot be asked for again', () => {
    // Search seeds until a real offer shows up, then buy it.
    for (let seed = 1; seed < 60; seed++) {
      const game = newGame(bluffy, seed);
      const r = game.submit('Wensleydale');
      const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
      if (!offer.real) continue;
      const res = game.answerBluff('real');
      const bought = res.state.requested.find((x) => x.bluff);
      assert.equal(bought.id, offer.cheeseId);
      game.advance();
      const again = game.submit(bought.name);
      assert.equal(said(again, 'repeat').length, 1);
      return;
    }
    assert.fail('no real offer encountered');
  });

  test('calling out an invented cheese does not add it to the list', () => {
    for (let seed = 1; seed < 60; seed++) {
      const game = newGame(bluffy, seed);
      const r = game.submit('Wensleydale');
      const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
      if (offer.real) continue;
      const res = game.answerBluff('invented');
      assert.equal(res.state.requested.length, 1);
      return;
    }
    assert.fail('no fictional offer encountered');
  });

  test('the same offer is never shown twice in a playthrough', () => {
    const game = newGame({ config: { bluff: { chance: 1, minGap: 0, maxPerRound: 1, minRequestIndex: 1 } } }, 4);
    const seen = new Set();
    const list = names(game);
    let idx = 0;
    for (let round = 1; round <= 4; round++) {
      const r = game.submit(list[idx++]);
      if (r.state.phase !== Phase.BLUFF) break;
      assert.ok(!seen.has(r.state.offer.id));
      seen.add(r.state.offer.id);
      const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
      game.answerBluff(offer.real ? 'real' : 'invented');
      game.advance();
    }
    assert.equal(seen.size, 4);
  });

  test('no bluff is offered on the final request of a round', () => {
    const game = newGame({ config: { bluff: { chance: 1, minGap: 0, maxPerRound: 5, minRequestIndex: 1 } } }, 8);
    const list = names(game);
    let r;
    for (let i = 0; i < 5 && game.phase !== Phase.ROUND_WON; i++) {
      r = game.submit(list[i]);
      if (game.phase === Phase.BLUFF) {
        const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
        game.phase = Phase.ASKING; // skip resolution; we only test scheduling
        game.pendingOffer = null;
        void offer;
      }
    }
    assert.equal(game.phase, Phase.ROUND_WON, 'round still ends via a sale on request 5');
  });
});

describe('Pet hate (the blue cheese joke)', () => {
  const hated = (seed = 1) => newGame({ config: { petHates: [petHateConfig()] } }, seed);

  test('the first "blue cheese" gets the whole rant and nothing is counted', () => {
    const game = hated();
    const r = game.submit('blue cheese');
    const rant = said(r, 'petHate');
    assert.equal(rant.length, 7);
    assert.deepEqual(rant.map((e) => e.text), [1, 2, 3, 4, 5, 6, 7].map((n) => `petHate tier 1 part ${n}`));
    assert.ok(rant.every((e) => e.who === 'monger'));
    assert.equal(eventsOf(r, 'petHate')[0].strike, 1);
    assert.equal(eventsOf(r, 'petHate')[0].id, 'blue');
    assert.equal(eventsOf(r, 'petHate')[0].mood, 'desperate');
    assert.ok(rant.every((e) => e.scene === null), 'the blue rant stays in the shop');
    assert.equal(r.events.at(-1).type, 'prompt');
    assert.equal(r.events.at(-1).kind, 'ask');
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.count, 0);
    assert.equal(r.state.score, 0);
    assert.equal(r.state.requested.length, 0);
    assert.equal(said(r, 'excuse').length, 0);
    assert.equal(eventsOf(r, 'gameOver').length, 0);
  });

  test('after the rant the player carries on as if nothing had happened', () => {
    const game = hated();
    game.submit('Bleu');
    const r = game.submit('Cheddar');
    assert.equal(r.state.count, 1);
    assert.equal(said(r, 'excuse').length, 1);
  });

  test('the rant is the one for the shopkeeper\'s current level', () => {
    const game = hated();
    game.count = game.required - 1;
    const level = game.level;
    assert.ok(level >= 3, `expected a late level, got ${level}`);
    const rant = said(game.submit('blue cheese'), 'petHate');
    assert.ok(rant.every((e, i) => e.text === `petHate tier ${level} part ${i + 1}`));
  });

  test('the second "blue cheese" ends the game at once', () => {
    const game = hated();
    game.submit('blue cheese');
    const r = game.submit('Blue Cheese');
    assert.equal(r.state.phase, Phase.GAME_OVER);
    const over = eventsOf(r, 'gameOver')[0];
    assert.equal(over.reason, 'ejected');
    assert.equal(eventsOf(r, 'petHate')[0].strike, 2);
    const eject = said(r, 'petHateEject');
    assert.equal(eject.length, 1);
    assert.match(eject[0].text, /Blue Cheese/);
    assert.equal(said(r, 'petHate').length, 0, 'the rant is not repeated');
    assert.equal(said(r, 'gameOver').length, 1);
    assert.equal(r.events.at(-1).kind, 'gameOver');
    assert.equal(game.submit('Brie').events.length, 0);
  });

  test('any wording counts for the second strike, and the final score is kept', () => {
    const game = hated();
    names(game).slice(0, 2).forEach((n) => game.submit(n));
    game.submit('bleu cheese');
    const r = game.submit('do you have any blue cheeses please');
    const over = eventsOf(r, 'gameOver')[0];
    assert.equal(over.reason, 'ejected');
    assert.equal(over.named, 2);
    assert.equal(over.score, game.score);
  });

  test('the first strike is remembered across rounds', () => {
    const game = hated();
    game.submit('blue cheese');
    const list = names(game);
    list.slice(0, 5).forEach((n) => game.submit(n));
    assert.equal(game.phase, Phase.ROUND_WON);
    game.advance();
    assert.equal(game.round, 2);
    const r = game.submit('blue cheese');
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'ejected');
  });

  test('starting a new game gives the player a fresh first strike', () => {
    const game = hated();
    game.submit('blue cheese');
    game.submit('blue cheese');
    assert.equal(game.phase, Phase.GAME_OVER);
    game.start();
    assert.equal(game.petHateStrikes.size, 0);
    const r = game.submit('blue cheese');
    assert.equal(said(r, 'petHate').length, 7);
    assert.equal(r.state.phase, Phase.ASKING);
  });

  test('named blue cheeses are ordinary requests and never earn a strike', () => {
    const game = hated();
    const r = game.submit('Blue Stilton');
    assert.equal(r.state.count, 1);
    assert.equal(r.state.requested[0].id, 'stilton');
    assert.equal(game.petHateStrikes.size, 0);
    assert.equal(said(game.submit('blue cheese'), 'petHate').length, 7);
  });

  test('saying it while a spelling is being confirmed does not strike', () => {
    const game = hated();
    game.submit('Mozarrella');
    assert.equal(game.phase, Phase.CONFIRM);
    const r = game.submit('blue cheese');
    assert.equal(r.state.phase, Phase.CONFIRM);
    assert.equal(game.petHateStrikes.size, 0);
  });

  test('a shop with no pet hate keeps treating blue cheese as a plain category', () => {
    const game = newGame();
    const r = game.submit('blue cheese');
    assert.equal(said(r, 'category').length, 1);
    assert.equal(game.submit('blue cheese').state.phase, Phase.ASKING);
    assert.equal(game.petHateStrikes.size, 0);
  });
});

describe('Pet hate (the vegan cheese joke)', () => {
  const both = (seed = 1) => newGame({ config: { petHates: [petHateConfig(), veganHateConfig()] } }, seed);
  const sayEvents = (r) => r.events.filter((e) => e.type === 'say');

  test('the first "vegan cheese" plays the stage direction, the two questions, the caged man, then the warning', () => {
    const game = both();
    const r = game.submit('vegan cheese');
    const says = sayEvents(r);
    assert.deepEqual(says.map((e) => e.kind), ['veganStage', 'veganAsk', 'veganAsk', 'veganCageIntro', 'veganCell1', 'veganCell1', 'veganCell1', 'veganAfter']);
    assert.deepEqual(says.map((e) => e.who), ['narrator', 'monger', 'monger', 'narrator', 'other', 'other', 'other', 'monger']);
    assert.equal(says[1].text, 'veganAsk line 1');
    assert.equal(says[2].text, 'veganAsk line 2');
    assert.equal(says[0].scene, null);
    assert.equal(says[1].scene, null);
    assert.ok(says.slice(3, 7).every((e) => e.scene === 'cage1'), 'the cage view runs from the stage direction to the last cell line');
    assert.ok(says.slice(4, 7).every((e) => e.title === 'THE CAGED MAN'));
    assert.equal(says[7].scene, null, 'the warning is back in the shop');
    assert.match(says[7].text, /^veganAfter tier 1 part [123]$/);
    const hate = eventsOf(r, 'petHate')[0];
    assert.deepEqual([hate.id, hate.strike, hate.mood], ['vegan', 1, 'smug']);
    assert.equal(r.events.at(-1).type, 'prompt');
    assert.equal(r.events.at(-1).kind, 'ask');
  });

  test('the first strike counts nothing and the player carries on', () => {
    const game = both();
    const r = game.submit('Vegan');
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.count, 0);
    assert.equal(r.state.score, 0);
    assert.equal(r.state.requested.length, 0);
    assert.equal(said(r, 'excuse').length, 0);
    assert.equal(eventsOf(r, 'gameOver').length, 0);
    assert.equal(game.submit('Cheddar').state.count, 1);
  });

  test('the second "vegan cheese" puts the player in the cage and ends the game', () => {
    const game = both();
    game.submit('vegan cheese');
    const r = game.submit('Vegan Cheese');
    assert.equal(r.state.phase, Phase.GAME_OVER);
    const says = sayEvents(r);
    assert.deepEqual(says.map((e) => e.kind), ['veganInvite', 'veganJoin', 'veganCell2', 'veganCell2', 'veganCell2', 'gameOver']);
    assert.equal(says[0].cue, 'wrong');
    assert.match(says[0].text, /^veganInvite tier 1 part [123] Vegan Cheese$/);
    assert.equal(says[0].scene, null, 'the invitation is still in the shop');
    assert.ok(says.slice(1).every((e) => e.scene === 'cage2'), 'everything after the invitation happens in the cage, including the game-over line');
    assert.equal(says[1].who, 'narrator');
    assert.ok(says.slice(2, 5).every((e) => e.who === 'other' && e.title === 'THE CAGED MAN'));
    const hate = eventsOf(r, 'petHate')[0];
    assert.deepEqual([hate.id, hate.strike], ['vegan', 2]);
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'caged');
    assert.equal(r.events.at(-1).kind, 'gameOver');
    assert.equal(game.submit('Brie').events.length, 0);
  });

  test('the game-over line outside a pet hate has no scene', () => {
    const game = both();
    game.submit('blue cheese');
    const r = game.submit('blue cheese');
    assert.equal(sayEvents(r).find((e) => e.kind === 'gameOver').scene, null);
  });

  test('blue and vegan keep separate strike counts', () => {
    const game = both();
    assert.equal(eventsOf(game.submit('blue cheese'), 'petHate')[0].id, 'blue');
    const r = game.submit('vegan cheese');
    assert.deepEqual([eventsOf(r, 'petHate')[0].id, eventsOf(r, 'petHate')[0].strike], ['vegan', 1]);
    assert.equal(r.state.phase, Phase.ASKING, 'one of each is not a second strike');
    assert.equal(eventsOf(game.submit('blue cheese'), 'gameOver')[0].reason, 'ejected');
  });

  test('the synonyms trigger the same joke', () => {
    for (const word of ['plant based cheese', 'dairy free', 'vegans']) {
      const game = both();
      assert.equal(eventsOf(game.submit(word), 'petHate')[0].id, 'vegan', word);
    }
  });

  test('the first strike is remembered across rounds and reset by a new game', () => {
    const game = both();
    game.submit('vegan cheese');
    names(game).slice(0, 5).forEach((n) => game.submit(n));
    assert.equal(game.phase, Phase.ROUND_WON);
    game.advance();
    assert.equal(eventsOf(game.submit('vegan cheese'), 'gameOver')[0].reason, 'caged');
    game.start();
    assert.equal(game.petHateStrikes.size, 0);
    assert.equal(eventsOf(game.submit('vegan cheese'), 'petHate')[0].strike, 1);
  });

  test('a real cheese with "vegan" nowhere in it is unaffected, and so is a shop without the joke', () => {
    const game = both();
    assert.equal(game.submit('Cheddar').state.count, 1);
    const plain = newGame();
    assert.equal(eventsOf(plain.submit('vegan cheese'), 'petHate').length, 0);
  });

  test('the cage scenes carry the "Fresh in" board; the shop scenes do not', () => {
    const game = both();
    const first = sayEvents(game.submit('vegan cheese'));
    const cage = first.filter((e) => e.scene === 'cage1');
    assert.ok(cage.length >= 4 && cage.every((e) => e.board));
    const { title, names } = cage[0].board;
    assert.equal(title, 'FRESH IN:');
    assert.equal(names.length, 4);
    assert.ok(cage.every((e) => e.board === cage[0].board), 'one board for the whole scene');
    assert.ok(first.filter((e) => !e.scene).every((e) => !('board' in e)));
    const rare = new Set(veganHateConfig().board.ids.map((id) => game.bundle.items.find((i) => i.id === id).name));
    assert.ok(names.every((n) => rare.has(n)));
  });

  test('the second strike shows the same board, even on the closing game-over line', () => {
    const game = both();
    const { names } = sayEvents(game.submit('vegan cheese')).find((e) => e.board).board;
    const second = sayEvents(game.submit('vegan cheese'));
    const inCage = second.filter((e) => e.scene === 'cage2');
    assert.equal(inCage.at(-1).kind, 'gameOver');
    assert.ok(inCage.every((e) => e.board && e.board.names.join() === names.join()));
    assert.ok(second.filter((e) => !e.scene).every((e) => !('board' in e)));
  });

  test('the board leaves out cheeses the player has already asked for', () => {
    const game = both();
    game.submit('Casu Marzu');
    game.submit('Stinking Bishop');
    const { names } = sayEvents(game.submit('vegan cheese')).find((e) => e.board).board;
    assert.equal(names.length, 4);
    assert.ok(!names.includes('Casu Marzu') && !names.includes('Stinking Bishop'));
  });

  test('a new game pins up a fresh board', () => {
    const game = both();
    game.submit('vegan cheese');
    assert.equal(game.petHateBoards.size, 1);
    game.start();
    assert.equal(game.petHateBoards.size, 0);
  });

  test('a hate without a board adds none to its events', () => {
    const game = newGame({ config: { petHates: [petHateConfig()] } });
    assert.ok(sayEvents(game.submit('blue cheese')).every((e) => !('board' in e)));
  });
});

describe('Pet hate (the cheesecake joke)', () => {
  const all = (seed = 1) => newGame({ config: { petHates: [petHateConfig(), veganHateConfig(), cheesecakeHateConfig()] } }, seed);
  const sayEvents = (r) => r.events.filter((e) => e.type === 'say');

  test('the first "cheesecake" plays the whole rant in the shop and counts nothing', () => {
    const game = all();
    const r = game.submit('Cheesecake');
    const says = sayEvents(r);
    assert.equal(says.length, 7);
    assert.ok(says.every((e) => e.kind === 'cheesecake' && e.who === 'monger' && e.scene === null));
    assert.deepEqual(says.map((e) => e.text), [1, 2, 3, 4, 5, 6, 7].map((n) => `cheesecake tier 1 part ${n}`));
    const hate = eventsOf(r, 'petHate')[0];
    assert.deepEqual([hate.id, hate.strike, hate.mood], ['cheesecake', 1, 'flustered']);
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.count, 0);
    assert.equal(r.events.at(-1).kind, 'ask');
    assert.equal(game.submit('Cheddar').state.count, 1);
  });

  test('the second "cheesecake" ejects the player', () => {
    const game = all();
    game.submit('cheesecake');
    const r = game.submit('New York cheesecake');
    assert.equal(r.state.phase, Phase.GAME_OVER);
    const eject = said(r, 'cheesecakeEject')[0];
    assert.equal(eject.cue, 'wrong');
    assert.equal(eject.scene, null);
    assert.match(eject.text, /^cheesecakeEject tier 1 part [123] New York cheesecake$/);
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'ejected');
    assert.equal(r.events.at(-1).kind, 'gameOver');
  });

  test('the spellings and wrappers trigger the same joke', () => {
    for (const word of ['cheesecakes', 'cheese cake', 'New York cheesecake']) {
      assert.equal(eventsOf(all().submit(word), 'petHate')[0].id, 'cheesecake', word);
    }
  });

  test('cheesecake, blue and vegan each keep their own strike count', () => {
    const game = all();
    for (const word of ['cheesecake', 'blue cheese', 'vegan cheese']) {
      const r = game.submit(word);
      assert.equal(eventsOf(r, 'petHate')[0].strike, 1, word);
      assert.equal(r.state.phase, Phase.ASKING, word);
    }
    assert.equal(eventsOf(game.submit('cheesecake'), 'gameOver')[0].reason, 'ejected');
  });

  test('a cheesecake strike does not make the next vegan request fatal', () => {
    const game = all();
    game.submit('cheesecake');
    const r = game.submit('vegan cheese');
    assert.equal(eventsOf(r, 'petHate')[0].strike, 1);
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(eventsOf(game.submit('vegan cheese'), 'gameOver')[0].reason, 'caged');
  });

  test('a shop without the joke treats "cheesecake" as an unknown cheese', () => {
    const game = newGame({ config: { petHates: [petHateConfig()] } });
    assert.equal(eventsOf(game.submit('cheesecake'), 'petHate').length, 0);
  });
});

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Game, Phase } from '../src/core/game.js';
import { ErrandDirector } from '../src/core/errand.js';
import { scoreErrandWin } from '../src/core/scoring.js';
import { makeBonusBundle, makeErrandBundle, makeErrandDef, petHateConfig, seeded } from './fixtures.js';

const eventsOf = (result, type) => result.events.filter((e) => e.type === type);
const said = (result, kind) => result.events.filter((e) => e.type === 'say' && e.kind === kind);

const REAL_ONLY = ['casu-marzu', 'stinking-bishop'];
const WINE = ['Merlot', 'Shiraz', 'Rioja', 'Malbec', 'Claret', 'Chianti', 'Riesling'];
const BREAD = ['Baguette', 'Ciabatta', 'Focaccia', 'Sourdough', 'Brioche', 'Pumpernickel', 'Bagel'];

function newGame(overrides = {}, seed = 1) {
  const game = new Game(makeErrandBundle(overrides), { rng: seeded(seed) });
  game.start();
  return game;
}

/** Cheeses the player has not asked for yet. */
const fresh = (game) =>
  game.bundle.items.filter((i) => !REAL_ONLY.includes(i.id) && !game.requestedIds.has(i.id)).map((i) => i.name);

/** Clears the current round, leaving the game in ROUND_WON. */
function clearRound(game) {
  const names = fresh(game);
  for (let i = 0; i < game.required; i++) game.submit(names[i]);
  assert.equal(game.phase, Phase.ROUND_WON);
}

/** Clears the round and walks into the errand that follows it. */
function enterErrand(game) {
  clearRound(game);
  const r = game.advance();
  assert.equal(r.state.phase, Phase.ERRAND);
  return r;
}

describe('errand scheduling', () => {
  test('a cleared round sends the player on the errand that follows it, before the next round', () => {
    const game = newGame();
    clearRound(game);
    const r = game.advance();
    assert.equal(r.state.phase, Phase.ERRAND);
    assert.equal(r.state.round, 1);
    const start = eventsOf(r, 'errandStart');
    assert.equal(start.length, 1);
    assert.equal(start[0].id, 'wine');
    assert.equal(start[0].required, 5);
    assert.equal(start[0].theme.keeper, 'MR WINE');
    assert.equal(r.state.errand.label, 'WINE RUN');
  });

  test('the send-off, arrival and introduction are all said, in order, before the first question', () => {
    const game = newGame();
    clearRound(game);
    const r = game.advance();
    const kinds = r.events.map((e) => e.kind ?? e.type);
    assert.deepEqual(kinds.filter((k) => ['errandSend', 'errandStart', 'errandArrive', 'errandIntro'].includes(k)), [
      'errandSend', 'errandSend', 'errandSend', 'errandSend', 'errandStart', 'errandArrive', 'errandIntro', 'errandIntro', 'errandIntro',
    ]);
    assert.equal(r.events.at(-1).type, 'prompt');
    assert.equal(r.events.at(-1).kind, 'ask');
  });

  test('each errand happens once, then the game carries on with the next round', () => {
    const game = newGame();
    enterErrand(game);
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    const back = game.submit('');
    assert.equal(back.state.phase, Phase.ASKING);
    assert.equal(back.state.round, 2);
    assert.equal(back.state.errand, null);
    clearRound(game);
    const second = game.advance();
    assert.equal(eventsOf(second, 'errandStart')[0].id, 'bread');
    BREAD.slice(0, 5).forEach((n) => game.submit(n));
    game.submit('');
    clearRound(game);
    const third = game.advance();
    assert.equal(eventsOf(third, 'errandStart').length, 0);
    assert.equal(third.state.round, 4);
  });

  test('an errand is never sent after the final round', () => {
    const game = newGame({ config: { rounds: { start: 5, step: 5, killScreen: 1 } } });
    clearRound(game);
    const r = game.advance();
    assert.equal(eventsOf(r, 'errandStart').length, 0);
    assert.equal(eventsOf(r, 'killScreen').length, 1);
    assert.equal(r.state.phase, Phase.GAME_OVER);
  });

  test('a shop with no errands plays exactly as before', () => {
    const game = new Game(makeErrandBundle({ errands: [] }), { rng: seeded(1) });
    game.start();
    clearRound(game);
    const r = game.advance();
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.round, 2);
    assert.equal(r.state.errand, null);
  });

  test('the director picks the earliest unfinished errand that is due', () => {
    const d = new ErrandDirector([makeErrandDef('wine', 3), makeErrandDef('bread', 7)], seeded(1));
    assert.equal(d.dueAfter(2), null);
    assert.equal(d.dueAfter(3).id, 'wine');
    assert.equal(d.dueAfter(6).id, 'wine');
    d.errands[0].done = true;
    assert.equal(d.dueAfter(6), null);
    assert.equal(d.dueAfter(7).id, 'bread');
    d.reset();
    assert.equal(d.dueAfter(3).id, 'wine');
  });
});

describe('errand rules', () => {
  test('the keeper makes excuses for four goes and sells on the fifth valid, distinct product', () => {
    const game = newGame();
    enterErrand(game);
    for (let i = 0; i < 4; i++) {
      const r = game.submit(WINE[i]);
      assert.equal(r.state.phase, Phase.ERRAND, `still refusing after go ${i + 1}`);
      assert.equal(said(r, 'excuse').length, 1);
      assert.equal(r.state.errand.count, i + 1);
      assert.equal(eventsOf(r, 'errandWon').length, 0);
    }
    const last = game.submit(WINE[4]);
    assert.equal(last.state.phase, Phase.ERRAND_WON);
    assert.equal(eventsOf(last, 'errandWon').length, 1);
    assert.equal(said(last, 'excuse').length, 0);
    assert.equal(last.events.at(-1).kind, 'return');
  });

  test('answers that are not a valid new product do not use up a go', () => {
    const game = newGame();
    enterErrand(game);
    game.submit('Merlot');
    const count = () => game.errand.count;
    assert.equal(count(), 1);

    assert.equal(said(game.submit('Qwertyuiop'), 'unknown').length, 1);
    assert.equal(said(game.submit('wine'), 'category').length, 1);
    assert.equal(said(game.submit('merlot'), 'repeat').length, 1);
    assert.equal(game.submit('').events.length, 0);
    assert.equal(count(), 1);
    assert.equal(game.phase, Phase.ERRAND);
  });

  test('a family word suggests example products, skipping any already asked for', () => {
    const game = newGame();
    enterErrand(game);
    assert.match(said(game.submit('wine'), 'category')[0].text, /Merlot, Shiraz or Rioja/);
    game.submit('Shiraz');
    const again = said(game.submit('red wine'), 'category')[0].text;
    assert.match(again, /Merlot, Rioja or Malbec/);
    assert.doesNotMatch(again, /Shiraz/);
    assert.equal(game.errand.count, 1);
    assert.equal(game.phase, Phase.ERRAND);
  });

  test('a file with no examples still suggests common products rather than showing a raw placeholder', () => {
    const game = newGame({ errands: [makeErrandDef('wine', 1, { examples: undefined })] });
    enterErrand(game);
    const text = said(game.submit('wine'), 'category')[0].text;
    assert.doesNotMatch(text, /\{examples\}/);
    assert.match(text, /Merlot, Malbec or Riesling/);
  });

  test('a cheese asked for in the wrong shop earns a jibe, not a go', () => {
    const game = newGame();
    enterErrand(game);
    const r = game.submit('Cheddar');
    assert.equal(said(r, 'wrongProduct').length, 1);
    assert.equal(said(r, 'unknown').length, 0);
    assert.equal(game.errand.count, 0);
    assert.equal(game.phase, Phase.ERRAND);
  });

  test('a forbidden cheese word in the wrong shop is not a strike against the player', () => {
    const game = newGame({ config: { petHates: [petHateConfig()] } });
    enterErrand(game);
    const r = game.submit('blue');
    assert.equal(said(r, 'wrongProduct').length, 1);
    assert.equal(eventsOf(r, 'petHate').length, 0);
    assert.equal(game.petHateStrikes.size, 0);
    assert.equal(game.phase, Phase.ERRAND);
  });

  test('a near-miss spelling asks for confirmation, and only a yes counts', () => {
    const game = newGame();
    enterErrand(game);
    const ask = game.submit('Merlott');
    assert.equal(ask.state.phase, Phase.CONFIRM);
    assert.equal(said(ask, 'confirm').length, 1);
    assert.equal(game.errand.count, 0);

    const no = game.submit('no');
    assert.equal(no.state.phase, Phase.ERRAND);
    assert.equal(said(no, 'confirmNo').length, 1);
    assert.equal(game.errand.count, 0);

    game.submit('Merlott');
    const yes = game.submit('yes');
    assert.equal(yes.state.phase, Phase.ERRAND);
    assert.equal(game.errand.count, 1);
    assert.equal(said(yes, 'excuse').length, 1);
  });

  test('a confirmed typo is the same product as the correct spelling', () => {
    const game = newGame();
    enterErrand(game);
    game.submit('Merlott');
    game.answerConfirm(true);
    assert.equal(said(game.submit('Merlot'), 'repeat').length, 1);
    assert.equal(game.errand.count, 1);
  });

  test('aliases count as the same product', () => {
    const game = newGame();
    enterErrand(game);
    game.submit('Merlot special');
    assert.equal(game.errand.count, 1);
    assert.equal(said(game.submit('Merlot'), 'repeat').length, 1);
    assert.equal(game.errand.count, 1);
  });

  test('the product that is sold can be a confirmed near-miss too', () => {
    const game = newGame();
    enterErrand(game);
    WINE.slice(0, 4).forEach((n) => game.submit(n));
    game.submit('Rieslin');
    const r = game.submit('yes');
    assert.equal(r.state.phase, Phase.ERRAND_WON);
    assert.equal(eventsOf(r, 'errandWon')[0].item, 'Riesling');
  });

  test('quitting in the middle of an errand ends the game', () => {
    const game = newGame();
    enterErrand(game);
    game.submit('Merlot');
    const r = game.submit('quit');
    assert.equal(r.state.phase, Phase.GAME_OVER);
    assert.equal(r.state.errand, null);
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'walkout');
  });

  test('errand products are not cheeses: the cheese list is untouched and the next round starts clean', () => {
    const game = newGame();
    enterErrand(game);
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    assert.equal(game.requested.length, 5);
    assert.ok(game.requested.every((r) => !WINE.includes(r.name)));
    const back = game.submit('');
    assert.equal(back.state.count, 0);
    assert.equal(back.state.required, 10);
    // wine names are not cheeses
    assert.equal(said(game.submit('Merlot'), 'unknown').length, 1);
    assert.equal(game.count, 0);
  });
});

describe('errand excuses', () => {
  const collect = (game, texts, ids) => (r) => {
    for (const e of r.events.filter((ev) => ev.type === 'say' && ev.kind === 'excuse')) {
      texts.push(e.text);
      if (e.meta?.id) ids.push(e.meta.id);
    }
    return r;
  };

  test('no excuse is repeated across a whole game of rounds and errands', () => {
    const game = newGame();
    const texts = [];
    const ids = [];
    const take = collect(game, texts, ids);
    const clear = () => {
      const names = fresh(game);
      for (let i = 0; i < game.required; i++) take(game.submit(names[i]));
    };
    clear();
    take(game.advance());
    WINE.slice(0, 5).forEach((n) => take(game.submit(n)));
    take(game.submit(''));
    clear();
    take(game.advance());
    BREAD.slice(0, 5).forEach((n) => take(game.submit(n)));
    take(game.submit(''));
    clear();
    assert.ok(texts.length >= 4 + 4 + 4 + 9 + 9, `expected plenty of excuses, got ${texts.length}`);
    assert.equal(new Set(texts).size, texts.length, 'an excuse repeated');
    assert.equal(new Set(ids).size, ids.length, 'an excuse id repeated');
  });

  test('a keeper never reuses a premise within one errand, and each excuse is his own', () => {
    const game = newGame();
    enterErrand(game);
    const premises = [];
    for (let i = 0; i < 4; i++) {
      const r = game.submit(WINE[i]);
      const ex = said(r, 'excuse')[0];
      assert.match(ex.meta.id, /^w-/);
      premises.push(ex.meta.premise);
    }
    assert.equal(new Set(premises).size, 4);
  });

  test('the bread keeper sells from the bread bank', () => {
    const game = newGame();
    clearRound(game);
    game.advance();
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    game.submit('');
    clearRound(game);
    game.advance();
    const r = game.submit('Baguette');
    assert.match(said(r, 'excuse')[0].meta.id, /^b-/);
  });

  test('playing again forgets what the keeper has already said', () => {
    const game = newGame();
    enterErrand(game);
    game.submit('Merlot');
    assert.equal(game.errand.excuses.usedTexts.size, 1);
    game.start();
    enterErrand(game);
    assert.equal(game.errand.count, 0);
    assert.equal(game.errand.requested.length, 0);
    assert.equal(game.errand.done, false);
    assert.equal(game.errand.excuses.usedTexts.size, 0);
  });
});

describe('errand rewards', () => {
  test('the product goes in the basket, tagged with the errand, and the keeper sells it', () => {
    const game = newGame();
    enterErrand(game);
    ['Merlot', 'Shiraz', 'Malbec', 'Claret'].forEach((n) => game.submit(n));
    const r = game.submit('Rioja');
    const bought = eventsOf(r, 'bought');
    assert.equal(bought.length, 1);
    assert.equal(bought[0].name, 'Rioja');
    assert.equal(bought[0].how, 'wine');
    assert.deepEqual(r.state.basket.map((b) => b.how), ['sold', 'wine']);
    assert.equal(bought[0].count, 2);
    const sold = said(r, 'sold');
    assert.equal(sold.length, 1);
    assert.match(sold[0].text, /Rioja/);
  });

  test('both errands add to the basket alongside the cheeses', () => {
    const game = newGame();
    clearRound(game);
    game.advance();
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    game.submit('');
    clearRound(game);
    game.advance();
    BREAD.slice(0, 5).forEach((n) => game.submit(n));
    const hows = game.basket.map((b) => b.how);
    assert.deepEqual(hows, ['sold', 'wine', 'sold', 'bread']);
  });

  test('the round bonus is errandPoints plus the tier bonus of the product sold', () => {
    for (const [tier, name] of [[1, 'Merlot'], [2, 'Shiraz'], [3, 'Rioja']]) {
      const game = newGame();
      enterErrand(game);
      const before = game.score;
      WINE.filter((n) => n !== name).slice(0, 4).forEach((n) => game.submit(n));
      const r = game.submit(name);
      const won = eventsOf(r, 'errandWon')[0];
      const { scoring } = game.config;
      assert.equal(won.tier, tier);
      assert.equal(won.base, 150);
      assert.equal(won.bonus, scoring.tierBonus[tier]);
      assert.equal(won.points, 150 + scoring.tierBonus[tier]);
      assert.equal(game.score - before, won.points);
    }
  });

  test('scoreErrandWin tolerates a shop with no errandPoints and an unknown tier', () => {
    const scoring = { tierBonus: { 1: 300, 2: 150, 3: 50 } };
    assert.deepEqual(scoreErrandWin({ tier: 1 }, scoring), { base: 0, bonus: 300, total: 300 });
    assert.deepEqual(scoreErrandWin({ tier: 9 }, scoring), { base: 0, bonus: 0, total: 0 });
  });

  test('an errand is not a cleared round', () => {
    const game = newGame();
    enterErrand(game);
    assert.equal(game.roundsCleared, 1);
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    assert.equal(game.roundsCleared, 1);
    assert.equal(game.round, 1);
    assert.equal(game.submit('').state.round, 2);
  });

  test('coming back sets the scene: the narrator returns, Mr Rindley welcomes the player with the product', () => {
    const game = newGame();
    enterErrand(game);
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    const r = game.submit('');
    assert.equal(eventsOf(r, 'errandReturn')[0].id, 'wine');
    assert.equal(said(r, 'errandBack').length, 1);
    const welcome = said(r, 'errandWelcome')[0];
    assert.equal(welcome.who, 'monger');
    assert.match(welcome.text, /Claret/);
    assert.equal(said(r, 'roundIntro').length, 1);
    assert.equal(r.events.at(-1).kind, 'ask');
  });

  test('returnFromErrand does nothing outside a finished errand', () => {
    const game = newGame();
    assert.deepEqual(game.returnFromErrand().events, []);
    enterErrand(game);
    assert.deepEqual(game.returnFromErrand().events, []);
    assert.equal(game.phase, Phase.ERRAND);
  });
});

describe('errands alongside bonus duels', () => {
  const duelBundle = () => makeBonusBundle({ errands: [makeErrandDef('wine', 1)] });

  test('a round with a duel is cleared by the duel, then the errand follows', () => {
    const game = new Game(duelBundle(), { rng: seeded(1) });
    game.start();
    const names = fresh(game);
    for (const name of names) {
      game.submit(name);
      if (game.phase === Phase.BONUS) break;
    }
    assert.equal(game.phase, Phase.BONUS);
    while (game.phase === Phase.BONUS) game.answerRiddle(game.fight.current.correctIndex);
    assert.equal(game.phase, Phase.ROUND_WON);
    const r = game.advance();
    assert.equal(r.state.phase, Phase.ERRAND);
    assert.equal(eventsOf(r, 'errandStart')[0].id, 'wine');
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    const back = game.submit('');
    assert.equal(back.state.phase, Phase.ASKING);
    assert.equal(back.state.round, 2);
    assert.ok(game.basket.some((b) => b.how === 'bonus'));
    assert.ok(game.basket.some((b) => b.how === 'wine'));
  });
});

describe('errand state snapshot', () => {
  test('describes the shop visit and what has been asked for so far', () => {
    const game = newGame();
    enterErrand(game);
    game.submit('Merlot');
    const { errand } = game.snapshot();
    assert.deepEqual(errand, {
      id: 'wine',
      label: 'WINE RUN',
      noun: { singular: 'wine', plural: 'wines' },
      keeper: 'MR WINE',
      count: 1,
      required: 5,
      requested: [{ id: 'wine-0', name: 'Merlot', tier: 1 }],
    });
  });

  test('is null in the cheese shop', () => {
    assert.equal(newGame().snapshot().errand, null);
  });
});

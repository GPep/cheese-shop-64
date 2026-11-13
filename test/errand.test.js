import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Game, Phase } from '../src/core/game.js';
import { ErrandDirector } from '../src/core/errand.js';
import { scoreErrandWin } from '../src/core/scoring.js';
import { makeBonusBundle, makeErrandBundle, makeErrandDef, makeErrandHateBundle, makeErrandHateDef, makeErrandRantDef, petHateConfig, seeded } from './fixtures.js';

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

describe('errand pet hates', () => {
  const hateGame = (overrides = {}, seed = 1) => {
    const game = new Game(makeErrandHateBundle(overrides), { rng: seeded(seed) });
    game.start();
    return game;
  };
  const inShop = (overrides = {}, seed = 1) => {
    const game = hateGame(overrides, seed);
    enterErrand(game);
    return game;
  };
  const says = (r) => r.events.filter((e) => e.type === 'say');

  test('the first offence is a rant in the keeper\'s voice, costs no go, and the player carries on asking', () => {
    const game = inShop();
    const r = game.submit('wine rant');
    assert.deepEqual(says(r).map((e) => [e.kind, e.who, e.title]), [
      ['wineRant', 'foe', 'MR WINE'],
      ['wineRant', 'foe', 'MR WINE'],
    ]);
    const hate = eventsOf(r, 'petHate')[0];
    assert.deepEqual([hate.id, hate.strike, hate.mood], ['wine-rant', 1, 'flustered']);
    assert.equal(eventsOf(r, 'gameOver').length, 0);
    assert.equal(r.state.phase, Phase.ERRAND);
    assert.equal(game.errand.count, 0);
    assert.equal(r.events.at(-1).type, 'prompt');
    assert.match(r.events.at(-1).text, /^wine ask \d$/, 'the errand question, not the cheese shop one');
    assert.equal(game.submit('Merlot').state.errand.count, 1);
  });

  test('the second offence ends the game in that keeper\'s voice', () => {
    const game = inShop();
    game.submit('wine rant');
    const r = game.submit('Wine Rants');
    assert.equal(r.state.phase, Phase.GAME_OVER);
    assert.deepEqual(eventsOf(r, 'petHate').map((e) => [e.id, e.strike]), [['wine-rant', 2]]);
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'ejected');
    const [out, closer] = says(r);
    assert.equal(out.cue, 'wrong');
    assert.deepEqual([out.who, out.title], ['foe', 'MR WINE']);
    assert.match(out.text, /^wineRantEject [123] Wine Rants$/);
    assert.deepEqual([closer.kind, closer.who, closer.title], ['gameOver', 'foe', 'MR WINE']);
    assert.match(closer.text, /^wineGameOver [123] [1-9]\d* 1$/, 'the score and rounds cleared so far are filled in');
    assert.equal(r.state.errand?.id, 'wine', 'the side panel still shows the wine run while its keeper has the last word');
    assert.equal(game.submit('Merlot').events.length, 0);
  });

  test('a scene hate plays its story with the errand\'s own board, then returns to the shop for the warning', () => {
    const game = inShop();
    const r = game.submit('wine scene');
    const all = says(r);
    assert.deepEqual(all.map((e) => e.kind), ['wineStage', 'wineIntro', 'wineMan', 'wineMan', 'wineKeeper', 'wineAfter']);
    assert.deepEqual(all.map((e) => e.who), ['narrator', 'narrator', 'other', 'other', 'foe', 'foe']);
    assert.equal(all[4].title, 'MR WINE');
    assert.ok(all.slice(2, 4).every((e) => e.title === 'THE JUICE MAN'));
    assert.deepEqual(all.map((e) => e.scene), [null, 'vat1', 'vat1', 'vat1', 'vat1', null]);

    const scene = all.filter((e) => e.scene);
    assert.ok(scene.every((e) => e.board === scene[0].board), 'one board for the whole scene');
    assert.equal(scene[0].board.title, 'ON THE RACK:');
    assert.equal(scene[0].board.names.length, 3);
    const wines = new Set(game.errand.def.items.map((i) => i.name));
    assert.ok(scene[0].board.names.every((n) => wines.has(n)), 'the board lists wines, not cheeses');
    assert.ok(all.filter((e) => !e.scene).every((e) => !('board' in e)));
    assert.equal(r.state.phase, Phase.ERRAND);
    assert.match(r.events.at(-1).text, /^wine ask \d$/);
  });

  test('the board leaves out wines already asked for, and the second strike repeats it in the second scene', () => {
    const game = inShop();
    game.submit('Rioja');
    game.submit('Chianti');
    const first = says(game.submit('wine scene')).find((e) => e.board).board;
    assert.ok(!first.names.includes('Rioja') && !first.names.includes('Chianti'));
    const r = game.submit('wine scene');
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'caged');
    const all = says(r);
    assert.deepEqual(all.map((e) => e.kind), ['wineInvite', 'wineJoin', 'wineMan2', 'wineMan2', 'gameOver']);
    assert.deepEqual(all.map((e) => e.scene), [null, 'vat2', 'vat2', 'vat2', 'vat2']);
    assert.ok(all.filter((e) => e.scene).every((e) => e.board.names.join() === first.names.join()));
    assert.deepEqual([all[4].who, all[4].title], ['foe', 'MR WINE']);
  });

  test('strikes are kept per hate and never shared with the cheese shop', () => {
    const game = hateGame({ config: { petHates: [petHateConfig()] } });
    game.submit('blue cheese');
    enterErrand(game);
    assert.equal(eventsOf(game.submit('wine rant'), 'petHate')[0].strike, 1, 'the cheese-shop strike does not count here');
    assert.equal(eventsOf(game.submit('wine scene'), 'petHate')[0].strike, 1, 'each hate has its own count');
    assert.equal(game.phase, Phase.ERRAND);
    assert.equal(eventsOf(game.submit('wine scene'), 'gameOver')[0].reason, 'caged');
    assert.equal(game.petHateStrikes.get('blue'), 1);
  });

  test('a first offence is still remembered after the wine is bought and the player is back, until a new game', () => {
    const game = inShop();
    game.submit('wine rant');
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    assert.equal(game.phase, Phase.ERRAND_WON);
    game.submit('');
    assert.equal(game.petHateStrikes.get('wine-rant'), 1);
    game.start();
    assert.equal(game.petHateStrikes.size, 0);
    assert.equal(game.petHateBoards.size, 0);
  });

  test('the words belong to the shop they were written for', () => {
    const game = hateGame();
    assert.equal(eventsOf(game.submit('wine rant'), 'petHate').length, 0, 'in the cheese shop it is just an unknown cheese');
    assert.equal(game.petHateStrikes.size, 0);
    enterErrand(game);
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    game.submit('');
    clearRound(game);
    game.advance();
    assert.equal(game.errand.id, 'bread');
    assert.equal(eventsOf(game.submit('wine rant'), 'petHate').length, 0, 'the bread shop has no wine hates');
    assert.equal(game.petHateStrikes.size, 0);
  });

  test('an errand with no closing lines falls back to Mr Rindley\'s game-over line', () => {
    const def = makeErrandHateDef('wine', 1);
    const { gameOver, ...lines } = def.lines;
    assert.ok(gameOver);
    const game = new Game(makeErrandHateBundle({ errands: [{ ...def, lines }, makeErrandDef('bread', 2)] }), { rng: seeded(1) });
    game.start();
    enterErrand(game);
    game.submit('wine rant');
    const closer = says(game.submit('wine rant')).find((e) => e.kind === 'gameOver');
    assert.equal(closer.who, 'monger');
  });
});

describe('errand rants (red and white wine)', () => {
  const rantGame = () => {
    const game = new Game(makeErrandBundle({ errands: [makeErrandRantDef('wine', 1), makeErrandDef('bread', 2)] }), { rng: seeded(1) });
    game.start();
    enterErrand(game);
    return game;
  };
  const texts = (r, kind) => said(r, kind).map((e) => e.text);

  test('asking for red or white gets that colour\'s own rant, as a series of boxes from the keeper', () => {
    const game = rantGame();
    const red = game.submit('red wine');
    assert.deepEqual(texts(red, 'redRant'), ['wine red rant 1', 'wine red rant 2', 'wine red rant 3', 'wine red rant 4']);
    assert.ok(said(red, 'redRant').every((e) => e.who === 'foe' && e.title === 'MR WINE'));
    assert.equal(said(red, 'whiteRant').length, 0);
    assert.equal(said(red, 'category').length, 0);

    const white = game.submit('white wine');
    assert.deepEqual(texts(white, 'whiteRant'), ['wine white rant 1', 'wine white rant 2', 'wine white rant 3']);
    assert.equal(said(white, 'redRant').length, 0);
  });

  test('every way of naming a colour reaches the rant, filler words included', () => {
    for (const input of ['Red Wine', 'a glass of red wine', 'reds', 'some red please', 'RED']) {
      assert.equal(said(rantGame().submit(input), 'redRant').length, 4, input);
    }
    for (const input of ['white', 'a bottle of white wine']) {
      assert.equal(said(rantGame().submit(input), 'whiteRant').length, 3, input);
    }
  });

  test('a rant costs no go and no strike, and the keeper still asks for a product afterwards', () => {
    const game = rantGame();
    const r = game.submit('red wine');
    assert.equal(game.errand.count, 0);
    assert.equal(game.petHateStrikes.size, 0);
    assert.equal(eventsOf(r, 'petHate').length, 0);
    assert.equal(r.events.at(-1).kind, 'ask');
    assert.equal(game.phase, Phase.ERRAND);
    assert.equal(game.errand.ids.size, 0, 'a colour is not a product');
  });

  test('asking again gets one short line from the again bank, never the same twice running, and still costs nothing', () => {
    const game = rantGame();
    game.submit('red wine');
    const seen = [];
    for (let i = 0; i < 6; i++) {
      const r = game.submit(i % 2 ? 'red' : 'reds');
      assert.equal(said(r, 'redRant').length, 0, 'the full rant is not repeated');
      const again = said(r, 'redAgain');
      assert.equal(again.length, 1);
      seen.push(again[0].text);
    }
    assert.ok(seen.every((t, i) => i === 0 || t !== seen[i - 1]), 'no immediate repeat');
    assert.equal(new Set(seen.slice(0, 3)).size, 3, 'the first pass through the bank has no repeat');
    assert.equal(game.errand.count, 0);
    assert.equal(game.petHateStrikes.size, 0);
    assert.equal(game.phase, Phase.ERRAND);
  });

  test('each colour is remembered separately', () => {
    const game = rantGame();
    game.submit('red wine');
    assert.equal(said(game.submit('white wine'), 'whiteRant').length, 3, 'white has not been heard yet');
    assert.equal(said(game.submit('white wine'), 'whiteAgain').length, 1);
    assert.equal(said(game.submit('red wine'), 'redAgain').length, 1);
  });

  test('the generic family word still just suggests examples', () => {
    const game = rantGame();
    const r = game.submit('wine');
    assert.equal(said(r, 'category').length, 1);
    assert.equal(said(r, 'redRant').length + said(r, 'whiteRant').length, 0);
  });

  test('products can still be bought after a rant', () => {
    const game = rantGame();
    game.submit('red wine');
    WINE.slice(0, 5).forEach((n) => game.submit(n));
    assert.equal(game.phase, Phase.ERRAND_WON);
  });

  test('a new game forgets which rants were heard', () => {
    const game = rantGame();
    game.submit('red wine');
    game.start();
    enterErrand(game);
    assert.equal(said(game.submit('red wine'), 'redRant').length, 4);
  });

  test('a file with no rants behaves exactly as before', () => {
    const game = newGame();
    enterErrand(game);
    assert.equal(said(game.submit('red wine'), 'category').length, 1);
  });
});


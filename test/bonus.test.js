import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Game, Phase } from '../src/core/game.js';
import { BonusDirector, Fight } from '../src/core/bonus.js';
import { scoreBonusWin } from '../src/core/scoring.js';
import { baseConfig, bonusConfig, makeBonusBundle, makeBundle, makeItems, makeRiddles, makeThemes, seeded } from './fixtures.js';

const eventsOf = (result, type) => result.events.filter((e) => e.type === type);
const said = (result, kind) => result.events.filter((e) => e.type === 'say' && e.kind === kind);
const REAL_ONLY = ['casu-marzu', 'stinking-bishop'];

function newGame(overrides = {}, seed = 1) {
  const game = new Game(makeBonusBundle(overrides), { rng: seeded(seed) });
  game.start();
  return game;
}

const pool = (game) => game.bundle.items.filter((i) => !REAL_ONLY.includes(i.id)).map((i) => i.name);

/** Names the player has not asked for yet (a duel prize may have used one up). */
const fresh = (game) => pool(game).filter((n) => !game.requested.some((r) => r.name === n));

/** Ask for cheeses until the duel begins. Returns the result that opened it. */
function walkToDuel(game, names = fresh(game)) {
  let r;
  for (const name of names) {
    r = game.submit(name);
    if (game.phase === Phase.BONUS) return r;
    assert.equal(game.phase, Phase.ASKING, 'no duel by the time the round is won');
  }
  throw new Error('duel never started');
}

const rightIndex = (game) => game.fight.current.correctIndex;
const wrongIndex = (game) => (game.fight.current.correctIndex + 1) % 4;

function winDuel(game) {
  let r;
  while (game.phase === Phase.BONUS) r = game.answerRiddle(rightIndex(game));
  return r;
}

describe('BonusDirector scheduling', () => {
  const build = (config = bonusConfig(), seed = 1, riddles = makeRiddles()) => new BonusDirector(config, makeThemes(), riddles, seeded(seed));

  test('plans a duel only for scheduled rounds', () => {
    const d = build();
    d.startRound(1, { required: 5 });
    assert.equal(d.planned, true);
    d.startRound(3, { required: 15 });
    assert.equal(d.planned, false);
  });

  test('the trigger lands between the minimum index and the penultimate request, for any seed', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const d = build(bonusConfig(), seed);
      d.startRound(1, { required: 5 });
      assert.ok(d.plan.at >= 2 && d.plan.at <= 4, `seed ${seed}: at=${d.plan.at}`);
      assert.equal(d.shouldTrigger(d.plan.at - 1), false);
      assert.equal(d.shouldTrigger(d.plan.at), true);
    }
  });

  test('the trigger position varies between seeds', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 100; seed++) {
      const d = build(bonusConfig(), seed);
      d.startRound(2, { required: 10 });
      seen.add(d.plan.at);
    }
    assert.ok(seen.size >= 4, `only ${[...seen].join(',')}`);
    assert.ok([...seen].every((n) => n >= 2 && n <= 9));
  });

  test('never plans a duel on the final round', () => {
    const d = build();
    d.startRound(1, { required: 5, final: true });
    assert.equal(d.planned, false);
  });

  test('no duel without riddles, without the theme, or when the round is too short', () => {
    const none = build(bonusConfig(), 1, []);
    none.startRound(1, { required: 5 });
    assert.equal(none.planned, false);

    const missing = build({ ...bonusConfig(), schedule: [{ round: 1, theme: 'nowhere' }] });
    missing.startRound(1, { required: 5 });
    assert.equal(missing.planned, false);

    const tiny = build();
    tiny.startRound(1, { required: 1 });
    assert.equal(tiny.planned, false);
  });

  test('is inert when the shop has no bonus config', () => {
    const d = new BonusDirector(undefined, undefined, undefined, seeded(1));
    d.startRound(3, { required: 15 });
    assert.equal(d.planned, false);
    assert.equal(d.shouldTrigger(5), false);
  });

  test('begin consumes the plan', () => {
    const d = build();
    d.startRound(1, { required: 5 });
    const { theme, fight } = d.begin();
    assert.equal(theme.id, 'crypt');
    assert.ok(fight instanceof Fight);
    assert.equal(d.planned, false);
    assert.equal(d.shouldTrigger(99), false);
  });
});

describe('Fight', () => {
  const makeFight = (hearts = 3, toWin = 4, riddles = makeRiddles(20), seed = 3) => {
    const rng = seeded(seed);
    let n = 0;
    return new Fight({ theme: { id: 't' }, hearts, toWin, rng, nextRiddle: () => riddles[n++] });
  };
  const right = (f) => f.current.correctIndex;
  const wrong = (f) => (f.current.correctIndex + 1) % 4;

  test('starts with the first riddle dealt and four shuffled choices', () => {
    const f = makeFight();
    assert.equal(f.number, 1);
    assert.equal(f.view.choices.length, 4);
    assert.equal(new Set(f.view.choices).size, 4);
    assert.ok(f.view.choices.includes(f.current.riddle.answer));
    assert.equal(f.view.choices[right(f)], f.current.riddle.answer);
  });

  test('the view never reveals which choice is correct', () => {
    const f = makeFight();
    const json = JSON.stringify(f.view);
    assert.ok(!json.includes('correctIndex'));
    assert.ok(!json.includes('explanation'));
  });

  test('correct answers wound the foe and win at the target', () => {
    const f = makeFight();
    for (let i = 1; i <= 3; i++) {
      const r = f.answer(right(f));
      assert.equal(r.correct, true);
      assert.equal(r.result, null);
      assert.equal(r.foeHp, 4 - i);
    }
    const last = f.answer(right(f));
    assert.equal(last.result, 'won');
    assert.equal(last.foeHp, 0);
    assert.equal(f.hearts, 3);
  });

  test('wrong answers cost hearts and the fight is lost at zero', () => {
    const f = makeFight();
    assert.equal(f.answer(wrong(f)).hearts, 2);
    assert.equal(f.answer(wrong(f)).hearts, 1);
    const r = f.answer(wrong(f));
    assert.equal(r.result, 'lost');
    assert.equal(r.hearts, 0);
  });

  test('reports the right answer and explanation after each choice', () => {
    const f = makeFight();
    const { riddle, choices } = f.current;
    const r = f.answer(wrong(f));
    assert.equal(r.answer, riddle.answer);
    assert.equal(r.explanation, riddle.explanation);
    assert.equal(choices[r.correctIndex], riddle.answer);
  });

  test('a mixed fight can still be won with hearts to spare, using at most hearts + toWin - 1 riddles', () => {
    const f = makeFight();
    f.answer(wrong(f));
    f.answer(wrong(f));
    let last;
    while (!f.result) last = f.answer(right(f));
    assert.equal(last.result, 'won');
    assert.equal(f.hearts, 1);
    assert.equal(f.number, 6);
  });

  test('rejects invalid indices without costing anything', () => {
    const f = makeFight();
    for (const bad of [-1, 4, 1.5, NaN, undefined, null, '1']) assert.equal(f.answer(bad), null);
    assert.equal(f.hearts, 3);
    assert.equal(f.number, 1);
  });

  test('refuses answers once the fight is over', () => {
    const f = makeFight(1, 4);
    f.answer(wrong(f));
    assert.equal(f.result, 'lost');
    assert.equal(f.answer(0), null);
  });

  test('shuffling is deterministic for a seed and varies across seeds', () => {
    const order = (seed) => makeFight(3, 4, makeRiddles(20), seed).view.choices.join('|');
    assert.equal(order(5), order(5));
    const seen = new Set();
    for (let s = 1; s <= 30; s++) seen.add(makeFight(3, 4, makeRiddles(20), s).current.correctIndex);
    assert.equal(seen.size, 4, 'the right answer should land in every slot');
  });
});

describe('Riddle selection', () => {
  const build = (riddles, difficulty, seed = 1) => {
    const d = new BonusDirector(bonusConfig(), makeThemes(), riddles, seeded(seed));
    d.plan = { theme: makeThemes()[0], difficulty, at: 2 };
    return d;
  };

  test('riddles never repeat until the bank is exhausted, across several fights', () => {
    const riddles = makeRiddles(24);
    const d = build(riddles, null);
    const seen = new Set();
    for (let fightNo = 0; fightNo < 4; fightNo++) {
      d.plan = { theme: makeThemes()[0], difficulty: null, at: 2 };
      const { fight } = d.begin();
      seen.add(fight.current.riddle.id);
      while (!fight.result) {
        fight.answer(fight.current.correctIndex);
        if (fight.current) seen.add(fight.current.riddle.id);
      }
    }
    assert.equal(seen.size, 16, 'four fights of four riddles, all different');
  });

  test('recycles gracefully when the bank runs dry, but never repeats within a fight', () => {
    const d = build(makeRiddles(5), null);
    for (let fightNo = 0; fightNo < 6; fightNo++) {
      d.plan = { theme: makeThemes()[0], difficulty: null, at: 2 };
      const { fight } = d.begin();
      const ids = [fight.current.riddle.id];
      while (!fight.result) {
        fight.answer(fight.current.correctIndex);
        if (!fight.result) ids.push(fight.current.riddle.id);
      }
      assert.equal(new Set(ids).size, ids.length, `fight ${fightNo} repeated a riddle: ${ids}`);
    }
  });

  test('prefers riddles near the requested difficulty', () => {
    const counts = { 1: 0, 2: 0, 3: 0 };
    for (let seed = 1; seed <= 300; seed++) {
      const d = build(makeRiddles(60), 3, seed);
      const { fight } = d.begin();
      counts[fight.current.riddle.difficulty] += 1;
    }
    assert.ok(counts[3] > counts[2] && counts[2] > counts[1], JSON.stringify(counts));
    assert.ok(counts[1] > 0, 'easier riddles should still turn up occasionally');
  });
});

describe('Treasure', () => {
  const items = makeItems();
  const d = () => new BonusDirector(bonusConfig(), makeThemes(), makeRiddles(), seeded(1));
  const theme = makeThemes()[0];

  test('hands over one of the theme treasures', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const dir = new BonusDirector(bonusConfig(), makeThemes(), makeRiddles(), seeded(seed));
      assert.ok(REAL_ONLY.includes(dir.pickTreasure(theme, items, new Set()).id));
    }
  });

  test('skips treasures the player has already requested', () => {
    assert.equal(d().pickTreasure(theme, items, new Set(['casu-marzu'])).id, 'stinking-bishop');
  });

  test('falls back to an unrequested rare cheese, then to the next rarest, never to a more common one', () => {
    const both = new Set(REAL_ONLY);
    const rare = d().pickTreasure(theme, items, both);
    assert.equal(rare.tier, 3);
    assert.ok(!both.has(rare.id));

    const allRare = new Set(items.filter((i) => i.tier === 3).map((i) => i.id));
    const next = d().pickTreasure(theme, items, allRare);
    assert.equal(next.tier, 2, 'with every tier-3 cheese taken, the rarest left is tier 2');
    assert.ok(!allRare.has(next.id));

    const allButPopular = new Set(items.filter((i) => i.tier !== 1).map((i) => i.id));
    const last = d().pickTreasure(theme, items, allButPopular);
    assert.equal(last.tier, 1, 'only popular cheeses remain, so one of those is all there is');
  });

  test('a prize is never a popular cheese while any rarer one is free', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const dir = new BonusDirector(bonusConfig(), makeThemes(), makeRiddles(), seeded(seed));
      const taken = new Set(REAL_ONLY);
      for (let n = 0; n < 20; n++) {
        const prize = dir.pickTreasure(theme, items, taken);
        assert.ok(prize.tier >= 2, `${prize.name} is too common for a prize`);
        taken.add(prize.id);
      }
    }
  });

  test('ignores treasure ids that are not in the cheese list, and returns null when nothing is left', () => {
    const ghost = makeThemes()[1];
    const pick = d().pickTreasure(ghost, items, new Set());
    assert.ok(pick && pick.id !== 'no-such-cheese');
    assert.equal(d().pickTreasure(theme, items, new Set(items.map((i) => i.id))), null);
  });
});

describe('Bonus scoring', () => {
  const scoring = { roundPoints: 100, bonusWin: 200, heartBonus: 50 };

  test('round points plus a win bonus plus a bonus per remaining heart', () => {
    assert.deepEqual(scoreBonusWin({ round: 3, hearts: 2 }, scoring), { base: 300, bonus: 300, total: 600 });
    assert.equal(scoreBonusWin({ round: 1, hearts: 3 }, scoring).total, 450);
  });

  test('defaults to plain round points when the shop sets no bonus values', () => {
    assert.equal(scoreBonusWin({ round: 2, hearts: 3 }, { roundPoints: 100 }).total, 200);
  });
});

describe('Game: bonus duel flow', () => {
  test('the duel starts partway through the round, with a send-off, the door and the first riddle', () => {
    const game = newGame();
    const r = walkToDuel(game);
    assert.equal(r.state.phase, Phase.BONUS);
    assert.ok(r.state.count >= 2 && r.state.count <= 4);
    assert.ok(said(r, 'excuse').length === 0, 'the triggering request gets a send-off, not an excuse');

    const kinds = r.events.map((e) => (e.type === 'say' ? `say:${e.kind}` : e.type));
    assert.deepEqual(kinds, ['say:bonusSend', 'bonusStart', 'say:bonusArrive', 'say:intro', 'riddle', 'prompt']);
    assert.equal(r.events[0].who, 'monger');
    assert.equal(r.events[3].who, 'foe');
    assert.equal(r.events[3].title, 'Count Test');
    assert.equal(eventsOf(r, 'bonusStart')[0].theme.id, 'crypt');
    assert.equal(eventsOf(r, 'prompt')[0].kind, 'riddle');
  });

  test('the snapshot exposes the duel only while it is on', () => {
    const game = newGame();
    assert.equal(game.snapshot().bonus, null);
    const r = walkToDuel(game);
    const b = r.state.bonus;
    assert.equal(b.theme, 'crypt');
    assert.equal(b.hearts, 3);
    assert.equal(b.maxHearts, 3);
    assert.equal(b.foeHp, 4);
    assert.equal(b.number, 1);
    assert.equal(b.choices.length, 4);
    assert.ok(!JSON.stringify(r.state).includes('correctIndex'));
    winDuel(game);
    assert.equal(game.snapshot().bonus, null);
  });

  test('riddle events carry the question and choices', () => {
    const game = newGame();
    const riddle = eventsOf(walkToDuel(game), 'riddle')[0];
    assert.equal(riddle.choices.length, 4);
    assert.match(riddle.question, /^Riddle \d+/);
    assert.equal(riddle.of ?? riddle.foeMax, 4);
  });

  test('winning gives the treasure cheese, scores, and moves on to the next round', () => {
    const game = newGame();
    walkToDuel(game);
    const before = game.requested.length;
    const r = winDuel(game);

    assert.equal(r.state.phase, Phase.ROUND_WON);
    const won = eventsOf(r, 'roundWon')[0];
    assert.equal(won.how, 'bonus');
    assert.equal(won.base, 100);
    assert.equal(won.bonus, 200 + 3 * 50);
    assert.equal(r.state.score, 450);
    assert.equal(r.state.roundsCleared, 1);

    const end = eventsOf(r, 'bonusEnd')[0];
    assert.equal(end.won, true);
    assert.ok(REAL_ONLY.includes(end.treasure.id));
    assert.equal(won.item, end.treasure.name);

    assert.equal(game.requested.length, before + 1);
    const prize = game.requested.at(-1);
    assert.equal(prize.id, end.treasure.id);
    assert.equal(prize.bonus, true);
    assert.ok(game.requestedIds.has(prize.id));

    const next = game.advance();
    assert.equal(next.state.round, 2);
    assert.equal(next.state.required, 10);
    assert.equal(next.state.phase, Phase.ASKING);
  });

  test('the prize goes in the basket as a rare cheese the player now owns', () => {
    const game = newGame();
    walkToDuel(game);
    const r = winDuel(game);
    const [bought] = eventsOf(r, 'bought');
    const prize = eventsOf(r, 'bonusEnd')[0].treasure;
    assert.equal(bought.how, 'bonus');
    assert.equal(bought.id, prize.id);
    assert.equal(bought.tier, 3, 'duel prizes are rare cheeses');
    assert.equal(bought.count, 1);
    assert.deepEqual(r.state.basket.map((b) => [b.id, b.how, b.round]), [[prize.id, 'bonus', 1]]);
    const types = r.events.map((e) => e.type);
    assert.ok(types.indexOf('bought') < types.indexOf('roundWon'));
  });

  test('losing the duel buys nothing, and earlier purchases stay in the basket', () => {
    const game = newGame({ config: { bonus: { ...bonusConfig(), schedule: [{ round: 2, theme: 'crypt' }] } } });
    for (const n of fresh(game).slice(0, 5)) game.submit(n);
    game.advance();
    assert.equal(game.snapshot().basket.length, 1);
    walkToDuel(game);
    game.answerRiddle(wrongIndex(game));
    game.answerRiddle(wrongIndex(game));
    const r = game.answerRiddle(wrongIndex(game));
    assert.equal(r.state.phase, Phase.GAME_OVER);
    assert.equal(eventsOf(r, 'bought').length, 0);
    assert.equal(r.state.basket.length, 1);
    assert.equal(eventsOf(r, 'gameOver')[0].bought, 1);
  });

  test('the prize cheese counts as requested: asking for it later is a repeat', () => {
    const game = newGame();
    walkToDuel(game);
    const r = winDuel(game);
    const prize = eventsOf(r, 'bonusEnd')[0].treasure;
    game.advance();
    const again = game.submit(prize.name);
    assert.equal(again.state.phase, Phase.ASKING);
    assert.equal(again.state.count, 0);
    assert.equal(said(again, 'repeat').length, 1);
  });

  test('each heart still held adds to the bonus', () => {
    const game = newGame();
    walkToDuel(game);
    game.answerRiddle(wrongIndex(game));
    const r = winDuel(game);
    assert.equal(eventsOf(r, 'bonusEnd')[0].hearts, 2);
    assert.equal(r.state.score, 100 + 200 + 2 * 50);
  });

  test('a wrong answer costs a heart, reveals the right one, and deals a fresh riddle', () => {
    const game = newGame();
    const first = eventsOf(walkToDuel(game), 'riddle')[0];
    const right = rightIndex(game);
    const r = game.answerRiddle(wrongIndex(game));
    const res = eventsOf(r, 'riddleResult')[0];
    assert.equal(res.correct, false);
    assert.equal(res.hearts, 2);
    assert.equal(res.correctIndex, right);
    assert.equal(first.choices[right], res.answer);
    assert.match(res.explanation, /correct/);
    assert.equal(said(r, 'miss').length, 1);
    assert.equal(r.state.phase, Phase.BONUS);
    assert.equal(r.state.bonus.number, 2);
    assert.notEqual(eventsOf(r, 'riddle')[0].question, first.question);
  });

  test('a correct answer wounds the foe and he reacts', () => {
    const game = newGame();
    walkToDuel(game);
    const r = game.answerRiddle(rightIndex(game));
    const res = eventsOf(r, 'riddleResult')[0];
    assert.equal(res.correct, true);
    assert.equal(res.foeHp, 3);
    assert.equal(said(r, 'hit').length, 1);
    assert.equal(r.state.bonus.foeHp, 3);
  });

  test('losing all hearts throws the player out: game over with reason "bonus"', () => {
    const game = newGame();
    walkToDuel(game);
    game.answerRiddle(wrongIndex(game));
    game.answerRiddle(wrongIndex(game));
    const r = game.answerRiddle(wrongIndex(game));
    assert.equal(r.state.phase, Phase.GAME_OVER);
    const over = eventsOf(r, 'gameOver')[0];
    assert.equal(over.reason, 'bonus');
    assert.equal(eventsOf(r, 'bonusEnd')[0].won, false);
    assert.equal(said(r, 'lose').length, 1);
    assert.equal(r.state.bonus, null);
    assert.equal(r.state.roundsCleared, 0);
    assert.equal(r.state.score, 0);
  });

  test('answers can be typed as a letter, a number, or the choice itself', () => {
    for (const style of ['letter', 'number', 'text']) {
      const game = newGame();
      walkToDuel(game);
      const i = rightIndex(game);
      const typed = { letter: 'abcd'[i].toUpperCase(), number: String(i + 1), text: game.fight.view.choices[i].toLowerCase() }[style];
      const r = game.submit(typed);
      assert.equal(eventsOf(r, 'riddleResult')[0].correct, true, style);
    }
  });

  test('unintelligible input re-prompts and costs nothing', () => {
    const game = newGame();
    walkToDuel(game);
    for (const junk of ['', 'banana', 'e', '5', 'cheddar']) {
      const r = game.submit(junk);
      assert.equal(eventsOf(r, 'riddleResult').length, 0, junk);
      assert.equal(eventsOf(r, 'prompt')[0].kind, 'riddle');
    }
    assert.equal(game.fight.hearts, 3);
    assert.equal(game.fight.number, 1);
  });

  test('answerRiddle is ignored outside a duel and for bad indices', () => {
    const game = newGame();
    assert.deepEqual(game.answerRiddle(0).events, []);
    walkToDuel(game);
    const r = game.answerRiddle(9);
    assert.equal(eventsOf(r, 'riddleResult').length, 0);
    assert.equal(r.state.bonus.hearts, 3);
  });

  test('quitting mid-duel is a walkout', () => {
    const game = newGame();
    walkToDuel(game);
    const r = game.quit();
    assert.equal(eventsOf(r, 'gameOver')[0].reason, 'walkout');
    assert.equal(r.state.phase, Phase.GAME_OVER);
  });

  test('cheese requests are not accepted while the duel is on', () => {
    const game = newGame();
    walkToDuel(game);
    const count = game.count;
    const r = game.submit('Cheddar');
    assert.equal(eventsOf(r, 'riddleResult').length, 0);
    assert.equal(game.count, count);
    assert.equal(game.phase, Phase.BONUS);
  });

  test('the duel replaces the rest of the round, whichever request triggers it', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const game = newGame({}, seed);
      walkToDuel(game);
      assert.ok(game.count < game.required, `seed ${seed}`);
      winDuel(game);
      assert.equal(game.phase, Phase.ROUND_WON);
    }
  });
});

describe('Game: bonus and the rest of the game', () => {
  test('rounds with no scheduled duel play as normal', () => {
    const game = newGame();
    walkToDuel(game);
    winDuel(game);
    game.advance();
    walkToDuel(game); // round 2 has a duel too
    winDuel(game);
    game.advance();
    const rest = fresh(game);
    for (let i = 0; i < 14; i++) assert.equal(game.submit(rest[i]).state.phase, Phase.ASKING);
    const last = game.submit(rest[14]);
    assert.equal(last.state.phase, Phase.ROUND_WON);
    assert.equal(eventsOf(last, 'roundWon')[0].how, 'sold');
  });

  test('no bluff offer interrupts a round that holds a duel', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const config = { bluff: { chance: 1, minGap: 0, maxPerRound: 3, minRequestIndex: 1 } };
      const game = newGame({ config }, seed);
      const names = pool(game);
      let sawBonus = false;
      for (const name of names) {
        const r = game.submit(name);
        assert.equal(eventsOf(r, 'offer').length, 0, `seed ${seed}: bluff in a bonus round`);
        if (game.phase === Phase.BONUS) {
          sawBonus = true;
          break;
        }
      }
      assert.ok(sawBonus);
    }
  });

  test('bluffs still happen in ordinary rounds', () => {
    const config = { bluff: { chance: 1, minGap: 0, maxPerRound: 1, minRequestIndex: 1 } };
    const game = newGame({ config }, 4);
    walkToDuel(game);
    winDuel(game);
    game.advance();
    walkToDuel(game);
    winDuel(game);
    game.advance(); // round 3
    let offers = 0;
    for (const name of fresh(game).slice(0, 14)) {
      const r = game.submit(name);
      offers += eventsOf(r, 'offer').length;
      if (game.phase === Phase.BLUFF) break;
    }
    assert.equal(offers, 1);
  });

  test('a shop without a bonus block never starts a duel', () => {
    const game = new Game(makeBundle(), { rng: seeded(2) });
    game.start();
    for (const name of pool(game).slice(0, 4)) assert.notEqual(game.submit(name).state.phase, Phase.BONUS);
    assert.equal(game.bonus.planned, false);
  });

  test('a shop that lists riddles but no themes never starts a duel', () => {
    const game = newGame({ bonus: { version: 1, themes: [] } });
    for (const name of pool(game).slice(0, 4)) assert.notEqual(game.submit(name).state.phase, Phase.BONUS);
  });

  test('the final round never holds a duel, even when scheduled', () => {
    const bundle = makeBonusBundle({ config: { rounds: { start: 5, step: 5, killScreen: 1 } } });
    const game = new Game(bundle, { rng: seeded(3) });
    game.start();
    const names = pool(game);
    for (let i = 0; i < 4; i++) assert.equal(game.submit(names[i]).state.phase, Phase.ASKING);
    assert.equal(game.submit(names[4]).state.phase, Phase.ROUND_WON);
  });

  test('a duel won on the kill-screen round minus one still leads on correctly', () => {
    const bundle = makeBonusBundle({ config: { rounds: { start: 5, step: 5, killScreen: 2 } } });
    const game = new Game(bundle, { rng: seeded(3) });
    game.start();
    walkToDuel(game);
    winDuel(game);
    const next = game.advance();
    assert.equal(next.state.round, 2);
    assert.equal(next.state.finalRound, true);
    const names = fresh(game);
    for (let i = 0; i < 9; i++) assert.equal(game.submit(names[i]).state.phase, Phase.ASKING);
    assert.equal(game.submit(names[9]).state.phase, Phase.ROUND_WON);
    assert.equal(eventsOf(game.advance(), 'killScreen').length, 1);
  });

  test('restarting clears the duel state and riddle history', () => {
    const game = newGame();
    walkToDuel(game);
    game.answerRiddle(wrongIndex(game));
    game.reset();
    game.start();
    assert.equal(game.fight, null);
    assert.equal(game.bonus.usedRiddleIds.size, 0);
    assert.equal(game.snapshot().bonus, null);
  });

  test('a seeded game plays out identically twice', () => {
    const play = () => {
      const game = newGame({}, 11);
      const log = [walkToDuel(game).events];
      while (game.phase === Phase.BONUS) log.push(game.answerRiddle(rightIndex(game)).events);
      return JSON.stringify(log);
    };
    assert.equal(play(), play());
  });

  test('riddles never repeat across a whole game of duels', () => {
    const game = newGame();
    const questions = [];
    const collect = (r) => eventsOf(r, 'riddle').forEach((e) => questions.push(e.question));
    collect(walkToDuel(game));
    while (game.phase === Phase.BONUS) collect(game.answerRiddle(rightIndex(game)));
    game.advance();
    collect(walkToDuel(game));
    while (game.phase === Phase.BONUS) collect(game.answerRiddle(rightIndex(game)));
    assert.equal(new Set(questions).size, questions.length);
    assert.equal(questions.length, 8);
  });

  test('the fixture schedule matches what the director was given', () => {
    assert.deepEqual(baseConfig().bonus, undefined);
    assert.equal(makeBonusBundle().config.bonus.schedule.length, 2);
  });
});

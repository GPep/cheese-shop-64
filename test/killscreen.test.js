// The kill screen: clearing the final round ends the game with a crash instead of starting another round.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Game, Phase } from '../src/core/game.js';
import { buildScript, basicView, cuesCrossed, skipAction, errorText, T, DONE_AT } from '../src/ui/killscreen.js';
import { makeBundle, seeded } from './fixtures.js';

const eventsOf = (result, type) => result.events.filter((e) => e.type === type);

function newGame(killScreen, extra = {}) {
  const rounds = { start: 5, step: 5, ...(killScreen === undefined ? {} : { killScreen }) };
  const game = new Game(makeBundle({ config: { rounds, ...extra } }), { rng: seeded(1) });
  game.start();
  return game;
}

const poolOf = (game) => game.bundle.items.filter((i) => !['casu-marzu', 'stinking-bishop'].includes(i.id)).map((i) => i.name);

/** Names cheeses until the current round is won. Returns the last result. */
function winRound(game, pool, cursor) {
  let last;
  while (game.phase === Phase.ASKING) last = game.submit(pool[cursor.i++]);
  return last;
}

describe('Kill screen: core', () => {
  test('without a killScreen setting the game carries on past any round', () => {
    const game = newGame(undefined);
    const pool = poolOf(game);
    const cursor = { i: 0 };
    const won = winRound(game, pool, cursor);
    assert.equal(won.state.finalRound, false);
    assert.equal(eventsOf(won, 'roundWon')[0].final, false);
    const next = game.advance();
    assert.equal(next.state.round, 2);
    assert.equal(eventsOf(next, 'killScreen').length, 0);
  });

  test('rounds before the final one carry on normally', () => {
    const game = newGame(2);
    const pool = poolOf(game);
    const cursor = { i: 0 };
    assert.equal(game.snapshot().finalRound, false);
    const won = winRound(game, pool, cursor);
    assert.equal(eventsOf(won, 'roundWon')[0].final, false);
    const next = game.advance();
    assert.equal(next.state.round, 2);
    assert.equal(next.state.finalRound, true);
    assert.equal(next.state.phase, Phase.ASKING);
  });

  test('winning the final round scores it, flags it, and does not end the game yet', () => {
    const game = newGame(2);
    const pool = poolOf(game);
    const cursor = { i: 0 };
    winRound(game, pool, cursor);
    game.advance();
    const scoreBefore = game.score;
    const won = winRound(game, pool, cursor);
    const event = eventsOf(won, 'roundWon')[0];
    assert.equal(event.final, true);
    assert.equal(event.round, 2);
    assert.equal(won.state.phase, Phase.ROUND_WON);
    assert.equal(won.state.score, scoreBefore + event.points);
    assert.equal(eventsOf(won, 'prompt').at(-1).kind, 'continue');
    assert.equal(eventsOf(won, 'killScreen').length, 0);
  });

  test('continuing after the final round triggers the kill screen, then the game is over', () => {
    const game = newGame(2);
    const pool = poolOf(game);
    const cursor = { i: 0 };
    winRound(game, pool, cursor);
    game.advance();
    winRound(game, pool, cursor);
    const score = game.score;

    const result = game.advance();
    const kill = eventsOf(result, 'killScreen')[0];
    assert.deepEqual(kill, { type: 'killScreen', round: 2, total: 15, score, roundsCleared: 2, named: 15, bought: 2 });
    const over = eventsOf(result, 'gameOver')[0];
    assert.equal(over.reason, 'killscreen');
    assert.equal(over.score, score);
    assert.equal(eventsOf(result, 'prompt').at(-1).kind, 'gameOver');
    assert.equal(eventsOf(result, 'say').length, 0, 'the glitch sequence replaces the normal game-over line');
    assert.equal(result.state.phase, Phase.GAME_OVER);
    assert.equal(result.state.round, 2, 'there is no round 3');

    assert.deepEqual(game.submit('Cheddar').events, []);
    assert.deepEqual(game.advance().events, []);
  });

  test('a correct bluff call in the final round also triggers it', () => {
    const bluffy = { bluff: { chance: 1, minGap: 0, maxPerRound: 1, minRequestIndex: 1 } };
    const game = newGame(1, bluffy);
    const r = game.submit('Wensleydale');
    assert.equal(r.state.phase, Phase.BLUFF);
    const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
    const won = game.answerBluff(offer.real ? 'real' : 'invented');
    assert.equal(eventsOf(won, 'roundWon')[0].final, true);
    const result = game.advance();
    assert.equal(eventsOf(result, 'killScreen').length, 1);
    assert.equal(eventsOf(result, 'gameOver')[0].reason, 'killscreen');
  });

  test('losing a bluff or walking out in the final round is an ordinary game over', () => {
    const bluffy = { bluff: { chance: 1, minGap: 0, maxPerRound: 1, minRequestIndex: 1 } };
    const game = newGame(1, bluffy);
    const r = game.submit('Wensleydale');
    const offer = game.bundle.offers.find((o) => o.id === r.state.offer.id);
    const lost = game.answerBluff(offer.real ? 'invented' : 'real');
    assert.equal(eventsOf(lost, 'gameOver')[0].reason, 'bluff');
    assert.equal(eventsOf(lost, 'killScreen').length, 0);

    const walker = newGame(1);
    const out = walker.quit();
    assert.equal(eventsOf(out, 'gameOver')[0].reason, 'walkout');
    assert.equal(eventsOf(out, 'killScreen').length, 0);
  });

  test('cumulativeRequired adds up 5, 10, 15 ... (275 for round 10)', () => {
    const game = newGame(10);
    assert.equal(game.cumulativeRequired(1), 5);
    assert.equal(game.cumulativeRequired(3), 30);
    assert.equal(game.cumulativeRequired(10), 275);
  });

  test('a new playthrough starts from round 1 again after a kill screen', () => {
    const game = newGame(1);
    const pool = poolOf(game);
    winRound(game, pool, { i: 0 });
    game.advance();
    assert.equal(game.phase, Phase.GAME_OVER);
    const fresh = game.start();
    assert.equal(fresh.state.round, 1);
    assert.equal(fresh.state.phase, Phase.ASKING);
  });
});

describe('Kill screen: timeline and BASIC text', () => {
  const config = { error: '?OUT OF {product} ERROR IN {total}', ready: 'READY.', subtitle: 'X' };
  const script = buildScript(config, { title: 'CHEESE SHOP 64', product: 'cheese', total: 275 });
  const rel = (ms) => T.basic + ms;

  test('the error message names the product and the total', () => {
    assert.equal(errorText(config, { product: 'cheese', total: 275 }), '?OUT OF CHEESE ERROR IN 275');
  });

  test('the BASIC screen builds up in order and fits 38 columns', () => {
    assert.ok(script.every((s) => s.text.length <= 38));
    assert.equal(basicView(T.basic - 1, script).cursor, null);
    assert.deepEqual(basicView(T.basic, script).rows, []);
    const banner = basicView(rel(500), script).rows.map((r) => r.text);
    assert.deepEqual(banner, ['   **** CHEESE SHOP 64 BASIC V2 ****']);
    const done = basicView(DONE_AT, script);
    const lines = done.rows.map((r) => r.text);
    assert.deepEqual(lines.slice(-3), ['RUN', '?OUT OF CHEESE ERROR IN 275', 'READY.']);
    assert.equal(done.done, true);
    assert.deepEqual(done.cursor, { row: 10, col: 0 });
  });

  test('RUN is typed one character at a time with the cursor following it', () => {
    const typing = script.find((s) => s.typed);
    const early = basicView(rel(typing.at + 160), script);
    assert.equal(early.rows.at(-1).text, 'R');
    assert.deepEqual(early.cursor, { row: typing.row, col: 1 });
    const later = basicView(rel(typing.at + 500), script);
    assert.equal(later.rows.at(-1).text, 'RUN');
  });

  test('the continue hint only shows once everything has been printed', () => {
    assert.equal(basicView(DONE_AT - 1, script).done, false);
    assert.equal(basicView(DONE_AT, script).done, true);
  });

  test('skipping jumps to the BASIC screen, then to the end, then finishes', () => {
    assert.deepEqual(skipAction(100), { action: 'ignore' });
    assert.deepEqual(skipAction(T.grace), { action: 'jump', to: T.basic });
    assert.deepEqual(skipAction(T.crash + 10), { action: 'jump', to: T.basic });
    assert.deepEqual(skipAction(T.basic + 10), { action: 'jump', to: DONE_AT });
    assert.deepEqual(skipAction(DONE_AT), { action: 'finish' });
  });

  test('sound cues: glitch ticks while it breaks, one crash, one error beep, none after skipping past', () => {
    const all = [];
    for (let t = 0; t < DONE_AT + 1000; t += 16) all.push(...cuesCrossed(t, t + 16));
    assert.equal(all.filter((c) => c === 'crash').length, 1);
    assert.equal(all.filter((c) => c === 'error').length, 1);
    assert.ok(all.filter((c) => c === 'glitch').length > 20);
    assert.equal(cuesCrossed(DONE_AT, DONE_AT + 5000).length, 0);
    assert.deepEqual(cuesCrossed(T.crash - 1, T.crash + 1), ['crash']);
  });
});

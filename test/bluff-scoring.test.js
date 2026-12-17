import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BluffDirector, BluffChoice } from '../src/core/bluff.js';
import { scoreRoundComplete, scoreBluffWin, roundPoints, tierBonus } from '../src/core/scoring.js';
import { makeOffers, baseConfig, seeded } from './fixtures.js';

const scoring = baseConfig().scoring;

describe('BluffDirector.resolve', () => {
  const real = { id: 'r', name: 'R', real: true };
  const fake = { id: 'f', name: 'F', real: false };

  test('saying REAL to a real cheese is correct', () => {
    assert.equal(BluffDirector.resolve(real, BluffChoice.REAL).correct, true);
  });
  test('saying INVENTED to a real cheese is wrong', () => {
    assert.equal(BluffDirector.resolve(real, BluffChoice.INVENTED).correct, false);
  });
  test('saying INVENTED to a fictional cheese is correct', () => {
    assert.equal(BluffDirector.resolve(fake, BluffChoice.INVENTED).correct, true);
  });
  test('saying REAL to a fictional cheese is wrong', () => {
    assert.equal(BluffDirector.resolve(fake, BluffChoice.REAL).correct, false);
  });
});

describe('BluffDirector scheduling', () => {
  const sure = { chance: 1, minGap: 2, maxPerRound: 1, minRequestIndex: 2 };
  const state = (requestIndex, requestedIds = new Set(), required = 5) => ({ requestIndex, required, requestedIds });

  test('respects minimum request index and never offers on the final request', () => {
    const d = new BluffDirector(makeOffers(), sure, seeded(1));
    d.noteRequest();
    assert.equal(d.shouldOffer(state(1)), false);
    d.noteRequest();
    assert.equal(d.shouldOffer(state(2)), true);
    assert.equal(d.shouldOffer(state(5)), false);
  });

  test('limits offers per round and enforces a gap', () => {
    const d = new BluffDirector(makeOffers(), { ...sure, maxPerRound: 2, minGap: 2 }, seeded(1));
    d.noteRequest();
    d.noteRequest();
    assert.ok(d.takeOffer());
    d.noteRequest();
    assert.equal(d.shouldOffer(state(3)), false, 'gap not yet reached');
    d.noteRequest();
    assert.equal(d.shouldOffer(state(4)), true);
    assert.ok(d.takeOffer());
    d.noteRequest();
    d.noteRequest();
    assert.equal(d.shouldOffer(state(4)), false, 'max per round reached');
    d.startRound();
    assert.equal(d.shouldOffer(state(4)), true, 'new round resets the cap');
  });

  test('holds offers back until minRound, and until enough cheeses have been named', () => {
    const d = new BluffDirector(makeOffers(), { ...sure, minRound: 3, minRequestIndex: 3, minGap: 0 }, seeded(1));
    for (const round of [1, 2]) assert.equal(d.shouldOffer({ ...state(4), round }), false, `round ${round}`);
    assert.equal(d.shouldOffer({ ...state(2), round: 3 }), false, 'only two cheeses named');
    assert.equal(d.shouldOffer({ ...state(3), round: 3 }), true);
    assert.equal(d.shouldOffer({ ...state(4), round: 9 }), true);
  });

  test('chance of zero never offers', () => {
    const d = new BluffDirector(makeOffers(), { ...sure, chance: 0 }, seeded(1));
    d.noteRequest();
    d.noteRequest();
    for (let i = 0; i < 50; i++) assert.equal(d.shouldOffer(state(3)), false);
  });

  test('never repeats an offer within a playthrough', () => {
    const offers = makeOffers();
    const d = new BluffDirector(offers, sure, seeded(9));
    const seen = new Set();
    for (let i = 0; i < offers.length; i++) {
      const o = d.takeOffer();
      assert.ok(o);
      assert.ok(!seen.has(o.id));
      seen.add(o.id);
    }
    assert.equal(d.takeOffer(), null);
    assert.equal(d.shouldOffer(state(3)), false);
  });

  test('does not offer a real cheese the player has already requested', () => {
    const d = new BluffDirector(makeOffers(), sure, seeded(2));
    const requested = new Set(['casu-marzu', 'stinking-bishop']);
    for (let i = 0; i < 2; i++) {
      const o = d.takeOffer(requested);
      assert.equal(o.real, false);
    }
    assert.equal(d.takeOffer(requested), null);
  });
});

describe('scoring', () => {
  test('round points scale with the round number', () => {
    assert.equal(roundPoints(1, scoring), 100);
    assert.equal(roundPoints(3, scoring), 300);
  });

  test('popular cheeses earn bigger bonuses', () => {
    assert.ok(tierBonus(1, scoring) > tierBonus(2, scoring));
    assert.ok(tierBonus(2, scoring) > tierBonus(3, scoring));
    assert.equal(tierBonus(9, scoring), 0);
  });

  test('scoreRoundComplete combines base and tier bonus', () => {
    assert.deepEqual(scoreRoundComplete({ round: 2, tier: 1 }, scoring), { base: 200, bonus: 300, total: 500 });
    assert.deepEqual(scoreRoundComplete({ round: 1, tier: 3 }, scoring), { base: 100, bonus: 50, total: 150 });
  });

  test('scoreBluffWin adds the flat bluff bonus', () => {
    assert.deepEqual(scoreBluffWin({ round: 3 }, scoring), { base: 300, bonus: 150, total: 450 });
  });
});

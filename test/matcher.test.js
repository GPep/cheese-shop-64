import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Matcher, MatchStatus } from '../src/core/matcher.js';
import { candidates, distance, normalise, format } from '../src/core/text.js';
import { makeItems } from './fixtures.js';

const matcher = new Matcher(makeItems(), ['cheese', 'blue cheese', 'goat cheese', 'soft cheese']);

describe('text helpers', () => {
  test('normalise strips accents, case, punctuation and apostrophes', () => {
    assert.equal(normalise('  GRUYÈRE!! '), 'gruyere');
    assert.equal(normalise("Vacherin Mont d'Or"), 'vacherin mont dor');
    assert.equal(normalise('Parmigiano-Reggiano'), 'parmigiano reggiano');
  });

  test('normalise folds letters that accent-stripping leaves alone', () => {
    assert.equal(normalise('Samsø'), 'samso');
    assert.equal(normalise('Weißlacker'), 'weisslacker');
    assert.equal(normalise('Gołka'), 'golka');
    assert.equal(normalise('Æbleskiver'), 'aebleskiver');
  });

  test('candidates strip filler phrases', () => {
    assert.ok(candidates('Do you have any Cheddar cheese, please?').includes('cheddar'));
    assert.ok(candidates("I'd like a slice of Brie").includes('brie'));
    assert.ok(candidates('can I have some Stilton').includes('stilton'));
  });

  test('distance handles substitutions, transpositions and bounds', () => {
    assert.equal(distance('brie', 'brie'), 0);
    assert.equal(distance('mozarella', 'mozzarella'), 1);
    assert.equal(distance('chedadr', 'cheddar'), 1); // transposition
    assert.ok(distance('abcdefgh', 'zzzzzzzz', 2) > 2);
  });

  test('format substitutes known placeholders only', () => {
    assert.equal(format('Hi {name} {other}', { name: 'Bob' }), 'Hi Bob {other}');
  });
});

describe('Matcher', () => {
  test('exact name, case and accent insensitive', () => {
    assert.equal(matcher.match('CHEDDAR').item.id, 'cheddar');
    assert.equal(matcher.match('gruyere').item.id, 'gruyere');
    assert.equal(matcher.match('Gruyère').item.id, 'gruyere');
  });

  test('aliases and synonyms resolve to the same item', () => {
    for (const text of ['Parmesan', 'parmigiano reggiano', 'Parmigiano-Reggiano', 'parmigianoreggiano']) {
      assert.equal(matcher.match(text).item.id, 'parmesan', text);
    }
    for (const text of ['Halloumi', 'haloumi', 'Hellim']) {
      assert.equal(matcher.match(text).item.id, 'halloumi', text);
    }
    assert.equal(matcher.match('swiss cheese').item.id, 'emmental');
    assert.equal(matcher.match('Emmenthal').item.id, 'emmental');
  });

  test('ignores filler words and a trailing "cheese"', () => {
    assert.equal(matcher.match('Do you have any Cheddar cheese, please?').item.id, 'cheddar');
    assert.equal(matcher.match('a slice of Brie').item.id, 'brie');
    assert.equal(matcher.match('stilton cheese').item.id, 'stilton');
    assert.equal(matcher.match('cottage cheese').item.id, 'cottage-cheese');
  });

  test('spacing and apostrophe variants match', () => {
    assert.equal(matcher.match('redleicester').item.id, 'red-leicester');
    assert.equal(matcher.match('Vacherin Mont dOr').item.id, 'vacherin-mont-d-or');
    assert.equal(matcher.match('mont d or').item.id, 'vacherin-mont-d-or');
  });

  test('typos ask for confirmation instead of silently counting', () => {
    const m = matcher.match('Mozarrella');
    assert.equal(m.status, MatchStatus.CONFIRM);
    assert.equal(m.item.id, 'mozzarella');
    assert.equal(matcher.match('chedar').status, MatchStatus.CONFIRM);
    assert.equal(matcher.match('stiltonn').item.id, 'stilton');
  });

  test('very short names require exact input', () => {
    assert.equal(matcher.match('bri').status, MatchStatus.UNKNOWN);
    assert.equal(matcher.match('brie').status, MatchStatus.MATCH);
  });

  test('unrecognised names are unknown', () => {
    assert.equal(matcher.match('Spreadable Moonlight').status, MatchStatus.UNKNOWN);
    assert.equal(matcher.match('   ').status, MatchStatus.EMPTY);
  });

  test('category words are not cheeses', () => {
    assert.equal(matcher.match('blue cheese').status, MatchStatus.CATEGORY);
    assert.equal(matcher.match('any cheese').status, MatchStatus.CATEGORY);
    assert.equal(matcher.match('Goat cheese').status, MatchStatus.CATEGORY);
  });

  test('already requested items are reported as repeats, including via alias or typo', () => {
    const used = new Set(['mozzarella', 'parmesan']);
    assert.equal(matcher.match('Mozzarella', used).status, MatchStatus.REPEAT);
    assert.equal(matcher.match('mozzarella cheese', used).status, MatchStatus.REPEAT);
    assert.equal(matcher.match('Mozarrella', used).status, MatchStatus.REPEAT);
    assert.equal(matcher.match('parmigiano reggiano', used).item.id, 'parmesan');
    assert.equal(matcher.match('Parmigiano-Reggiano', used).status, MatchStatus.REPEAT);
    assert.equal(matcher.match('Cheddar', used).status, MatchStatus.MATCH);
  });

  test('reports alias collisions between different items', () => {
    const m = new Matcher([
      { id: 'a', name: 'Alpha', aliases: ['shared'], tier: 1 },
      { id: 'b', name: 'Beta', aliases: ['Shared'], tier: 1 },
    ]);
    assert.equal(m.collisions.length, 1);
  });
});

describe('Matcher pet-hate words', () => {
  const hates = [
    { id: 'blue', words: ['blue', 'bleu', 'blue cheeses'] },
    { id: 'vegan', words: ['vegan', 'plant based', 'dairy free'] },
  ];
  const hate = new Matcher(makeItems(), ['cheese', 'blue cheese', 'goat cheese'], hates);

  test('"blue cheese" in any of its spellings or wrappers is a pet hate', () => {
    for (const text of ['blue cheese', 'Blue Cheese', 'BLUE', 'bleu cheese', 'a blue cheese please', 'do you have any blue cheeses', 'blue-cheese!']) {
      const m = hate.match(text);
      assert.equal(m.status, MatchStatus.PET_HATE, text);
      assert.equal(m.id, 'blue', text);
    }
  });

  test('each pet hate reports which one it was', () => {
    for (const text of ['vegan cheese', 'Vegan Cheese', 'VEGAN', 'do you have any vegan cheese please', 'plant-based cheese', 'dairy free cheese', 'dairy-free']) {
      const m = hate.match(text);
      assert.equal(m.status, MatchStatus.PET_HATE, text);
      assert.equal(m.id, 'vegan', text);
    }
    assert.equal(hate.petHateFor('vegan cheese'), 'vegan');
    assert.equal(hate.petHateFor('Cheddar'), null);
    assert.equal(hate.isPetHate('blue cheese'), true);
    assert.equal(hate.isPetHate('Brie'), false);
  });

  test('named blues and anything with more words still match the catalogue', () => {
    assert.equal(hate.match('Blue Stilton').item.id, 'stilton');
    assert.equal(hate.match('stilton').status, MatchStatus.MATCH);
    assert.equal(hate.match('Goat cheese').status, MatchStatus.CATEGORY);
    assert.equal(hate.match('Spreadable Moonlight').status, MatchStatus.UNKNOWN);
  });

  test('an item that is itself a pet-hate word is still matched as that item', () => {
    const m = new Matcher([{ id: 'blue', name: 'Blue', aliases: [], tier: 1 }], [], [{ id: 'blue', words: ['blue'] }]);
    assert.equal(m.match('blue').status, MatchStatus.MATCH);
  });

  test('with no pet-hate words the same input is only a category', () => {
    assert.equal(matcher.match('blue cheese').status, MatchStatus.CATEGORY);
    assert.equal(matcher.match('blue').status, MatchStatus.UNKNOWN);
    assert.equal(matcher.match('vegan cheese').status, MatchStatus.UNKNOWN);
  });
});

describe('Matcher topics', () => {
  const topics = [
    { id: 'red-wine', words: ['red wine', 'reds', 'vin rouge'] },
    { id: 'white-wine', words: ['white wine', 'white'] },
  ];
  const wines = new Matcher([{ id: 'merlot', name: 'Merlot', aliases: [], tier: 1 }], ['wine', 'wines'], [], topics);

  test('a topic word is a category that says which topic it named', () => {
    for (const text of ['red wine', 'Red Wine', 'a glass of red wine', 'reds', 'Vin Rouge', 'RED-WINE!']) {
      const m = wines.match(text);
      assert.equal(m.status, MatchStatus.CATEGORY, text);
      assert.equal(m.topic, 'red-wine', text);
    }
    assert.equal(wines.match('a bottle of white please').topic, 'white-wine');
    assert.equal(wines.topicFor('white wine'), 'white-wine');
  });

  test('plain category words and products are not topics', () => {
    assert.deepEqual(wines.match('wine'), { status: MatchStatus.CATEGORY });
    assert.equal(wines.topicFor('wine'), null);
    assert.equal(wines.topicFor('Merlot'), null);
    assert.equal(wines.match('Merlot').status, MatchStatus.MATCH);
    assert.equal(wines.isCategory('red wine'), true);
  });

  test('an item named like a topic word is still that item', () => {
    const m = new Matcher([{ id: 'red', name: 'Red', aliases: [], tier: 1 }], [], [], [{ id: 'colour', words: ['red', 'green'] }]);
    assert.equal(m.match('red').status, MatchStatus.MATCH);
    assert.equal(m.match('green').topic, 'colour');
  });
});

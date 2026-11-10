// Small self-contained fixtures so the core logic can be tested without the real data files.
import { mulberry32 } from '../src/core/rng.js';

const REAL = [
  ['cheddar', 'Cheddar', ['cheddar cheese', 'english cheddar'], 1],
  ['mozzarella', 'Mozzarella', ['mozzarella cheese'], 1],
  ['stilton', 'Stilton', ['blue stilton'], 1],
  ['brie', 'Brie', [], 1],
  ['parmesan', 'Parmesan', ['parmigiano reggiano', 'Parmigiano-Reggiano'], 1],
  ['gruyere', 'Gruyère', ['gruyere'], 1],
  ['emmental', 'Emmental', ['emmenthal', 'swiss cheese'], 1],
  ['cottage-cheese', 'Cottage Cheese', [], 1],
  ['wensleydale', 'Wensleydale', [], 2],
  ['red-leicester', 'Red Leicester', ['leicester'], 2],
  ['halloumi', 'Halloumi', ['haloumi', 'hellim'], 2],
  ['gorgonzola', 'Gorgonzola', [], 2],
  ['vacherin-mont-d-or', "Vacherin Mont d'Or", ['mont dor'], 3],
  ['casu-marzu', 'Casu Marzu', [], 3],
  ['stinking-bishop', 'Stinking Bishop', [], 3],
];

const SYLLABLES = ['qua', 'blo', 'zin', 'fro', 'gri', 'ply', 'vex', 'dro', 'nub', 'kly'];

export function makeItems(extra = 40) {
  const items = REAL.map(([id, name, aliases, tier]) => ({ id, name, aliases, tier, country: 'Testland' }));
  for (let i = 0; i < extra; i++) {
    const name = `${SYLLABLES[i % 10]}${SYLLABLES[(i * 3 + 1) % 10]}${SYLLABLES[Math.floor(i / 10) + 4]}ton${i}`;
    const cap = name[0].toUpperCase() + name.slice(1);
    items.push({ id: `synthetic-${i}`, name: cap, aliases: [], tier: 2 + (i % 2), country: 'Testland' });
  }
  return items;
}

export function makeExcuses(count = 80) {
  const bank = [];
  for (let i = 0; i < count; i++) {
    bank.push({
      id: `g-${i}`,
      premise: `premise-${i}`,
      level: (i % 3) + 1,
      text: `Excuse number ${i} concerning {item}.`,
    });
  }
  bank.push({ id: 'c-0', premise: 'cheddar-special', level: 1, itemIds: ['cheddar'], text: 'Cheddar-specific excuse for {item}.' });
  bank.push({ id: 'c-1', premise: 'brie-special', level: 3, itemIds: ['brie'], text: 'Brie-specific excuse for {item}.' });
  return bank;
}

export function makeParts() {
  return {
    leads: ['Ah,', 'Alas,', 'Sadly,'],
    clauses: ['is on holiday', 'is in a meeting', 'has been mislaid'],
    closers: [', so no.', ', which is that.'],
  };
}

export function makeLines() {
  const mk = (key, extra = '') => [1, 2, 3].map((n) => `${key} line ${n}${extra}`);
  return {
    greeting: mk('greeting', ' {shop} {monger}'),
    roundIntro: mk('roundIntro', ' round {round} needs {required}'),
    ask: mk('ask'),
    unknown: mk('unknown', ' {input}'),
    category: mk('category', ' {input}'),
    repeat: mk('repeat', ' {item}'),
    confirm: mk('confirm', ' {input} {suggestion}'),
    confirmNo: mk('confirmNo'),
    sold: { 1: mk('sold1', ' {item}'), 2: mk('sold2', ' {item}'), 3: mk('sold3', ' {item}') },
    roundWon: mk('roundWon', ' {round} {item} {points}'),
    giveUp: mk('giveUp', ' {item}'),
    bluffIntro: mk('bluffIntro'),
    bluffPrompt: mk('bluffPrompt'),
    bluffWin: mk('bluffWin', ' {name}'),
    bluffLose: mk('bluffLose', ' {name}'),
    gameOver: mk('gameOver', ' {score} {rounds}'),
    help: mk('help'),
  };
}

export function makeOffers() {
  return [
    { id: 'casu-marzu', name: 'Casu Marzu', real: true, cheeseId: 'casu-marzu', pitch: 'Pitch casu', explanation: 'Real casu', sources: ['https://example.test/a'] },
    { id: 'stinking-bishop', name: 'Stinking Bishop', real: true, cheeseId: 'stinking-bishop', pitch: 'Pitch bishop', explanation: 'Real bishop', sources: ['https://example.test/b'] },
    { id: 'fake-1', name: 'Wenlock Blue Reserve', real: false, pitch: 'Pitch fake 1', explanation: 'Invented! 1' },
    { id: 'fake-2', name: 'Saint Ormond', real: false, pitch: 'Pitch fake 2', explanation: 'Invented! 2' },
  ];
}

export const baseConfig = () => ({
  id: 'test-shop',
  name: 'Test Emporium',
  monger: { name: 'Mr. Test' },
  rounds: { start: 5, step: 5 },
  scoring: { roundPoints: 100, tierBonus: { 1: 300, 2: 150, 3: 50 }, bluffBonus: 150, repeatPenalty: 0 },
  bluff: { chance: 0, minGap: 2, maxPerRound: 1, minRequestIndex: 2 },
  excuses: { levelThresholds: [0.34, 0.67], itemSpecificChance: 1 },
});

export function makeBundle(overrides = {}) {
  const config = { ...baseConfig(), ...(overrides.config ?? {}) };
  return {
    config,
    items: makeItems(),
    categories: ['cheese', 'blue cheese', 'goat cheese'],
    excuses: makeExcuses(),
    excuseParts: makeParts(),
    offers: makeOffers(),
    lines: makeLines(),
    ...overrides,
    config,
  };
}

export const seeded = (seed = 1) => mulberry32(seed);

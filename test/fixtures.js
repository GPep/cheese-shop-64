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
  const tiered = (key, count, extra = '') =>
    Object.fromEntries([1, 2, 3, 4].map((t) => [t, Array.from({ length: count }, (_, n) => `${key} tier ${t} part ${n + 1}${extra}`)]));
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
    riddlePrompt: mk('riddlePrompt'),
    gameOver: mk('gameOver', ' {score} {rounds}'),
    help: mk('help'),
    petHate: tiered('petHate', 7),
    petHateEject: tiered('petHateEject', 3, ' {input}'),
    veganStage: ['veganStage line 1'],
    veganAsk: ['veganAsk line 1', 'veganAsk line 2'],
    veganCageIntro: ['veganCageIntro line 1'],
    veganCell1: mk('veganCell1'),
    veganAfter: tiered('veganAfter', 3),
    veganInvite: tiered('veganInvite', 3, ' {input}'),
    veganJoin: ['veganJoin line 1'],
    veganCell2: mk('veganCell2'),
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

export const petHateConfig = () => ({
  id: 'blue',
  words: ['blue', 'bleu', 'blue cheeses'],
  subtitle: 'YOU SAID BLUE CHEESE ONCE TOO OFTEN.',
  ending: 'ejected',
  mood: 'desperate',
  warn: [{ lines: 'petHate' }],
  out: [{ lines: 'petHateEject', pick: 'one', cue: 'wrong' }],
});

export const veganHateConfig = () => ({
  id: 'vegan',
  words: ['vegan', 'vegans', 'plant based', 'dairy free'],
  subtitle: 'YOU ASKED FOR VEGAN CHEESE. TWICE.',
  ending: 'caged',
  mood: 'smug',
  warn: [
    { lines: 'veganStage', who: 'narrator' },
    { lines: 'veganAsk' },
    { lines: 'veganCageIntro', who: 'narrator', scene: 'cage1' },
    { lines: 'veganCell1', who: 'other', title: 'THE CAGED MAN', scene: 'cage1' },
    { lines: 'veganAfter', pick: 'one' },
  ],
  out: [
    { lines: 'veganInvite', pick: 'one', cue: 'wrong' },
    { lines: 'veganJoin', who: 'narrator', scene: 'cage2' },
    { lines: 'veganCell2', who: 'other', title: 'THE CAGED MAN', scene: 'cage2' },
  ],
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

export function makeThemes() {
  const mk = (key) => [1, 2, 3].map((n) => `${key} line ${n} {item} {answer}`);
  const lines = () => ({
    send: mk('send'),
    arrive: mk('arrive'),
    intro: mk('intro'),
    hit: { 1: mk('hit1'), 2: mk('hit2'), 3: mk('hit3'), 4: mk('hit4') },
    miss: { 1: mk('miss1'), 2: mk('miss2'), 3: mk('miss3'), 4: mk('miss4') },
    win: mk('win'),
    lose: mk('lose'),
  });
  return [
    { id: 'crypt', name: 'Castle Test', place: 'a crypt', foe: 'Count Test', door: 'CRYPT', treasure: ['casu-marzu', 'stinking-bishop'], lines: lines() },
    { id: 'tower', name: 'Tower Test', place: 'a tower', foe: 'Wizard Test', door: 'TOWER', treasure: ['no-such-cheese'], lines: lines() },
  ];
}

export function makeRiddles(count = 40) {
  const riddles = [];
  for (let i = 0; i < count; i++) {
    riddles.push({
      id: `r-${i}`,
      difficulty: (i % 3) + 1,
      question: `Riddle ${i}: which one is it?`,
      answer: `Right ${i}`,
      distractors: [`Wrong ${i}a`, `Wrong ${i}b`, `Wrong ${i}c`],
      explanation: `Right ${i} is correct because of reasons.`,
    });
  }
  return riddles;
}

export const bonusConfig = () => ({
  hearts: 3,
  riddlesToWin: 4,
  minRequestIndex: 2,
  schedule: [
    { round: 1, theme: 'crypt', difficulty: 1 },
    { round: 2, theme: 'tower', difficulty: 2 },
  ],
});

/** A bundle with the bonus feature switched on: rounds 1 and 2 each hold a duel. */
export function makeBonusBundle(overrides = {}) {
  const config = baseConfig();
  config.bonus = bonusConfig();
  config.scoring = { ...config.scoring, bonusWin: 200, heartBonus: 50 };
  return makeBundle({ bonus: { version: 1, themes: makeThemes() }, riddles: makeRiddles(), ...overrides, config: { ...config, ...(overrides.config ?? {}) } });
}

export const seeded = (seed = 1) => mulberry32(seed);

/** A stockroom maze trip (see data/shops/cheese-shop/maze-stockroom.json): a small maze, tier-3 prizes and every line group. */
export function makeMazeDef(id = 'stockroom', afterRound = 1, overrides = {}) {
  const mk = (key, extra = '', n = 4) => Array.from({ length: n }, (_, i) => `${id} ${key} ${i + 1}${extra}`);
  return {
    version: 1,
    id,
    afterRound,
    theme: { name: `${id} place`, place: id.toUpperCase(), door: `${id.toUpperCase()} DOOR`, label: id.toUpperCase(), scene: id },
    maze: { cols: 12, rows: 8, gaps: 2, blockers: 1, tries: 10 },
    run: { lives: 3, mice: 2, playerMs: 100, miceMs: 150, graceMs: 500, spawnDistance: 6 },
    prize: { ids: ['casu-marzu', 'stinking-bishop', 'no-such-cheese'] },
    lines: {
      send: mk('send'),
      arrive: mk('arrive'),
      intro: mk('intro', '', 3),
      caught: mk('caught', ' {lives}', 6),
      won: mk('won', ' {item} {points} {lives} {crumbs}'),
      lose: mk('lose', ' {crumbs} {points}'),
      back: mk('back'),
      welcome: mk('welcome', ' {item}'),
    },
    ...overrides,
  };
}

/** A bundle where a stockroom trip follows round 1 (a win pays 200, 2 a crumb and 50 a life left). */
export function makeMazeBundle(overrides = {}) {
  const config = baseConfig();
  config.scoring = { ...config.scoring, mazePoints: 200, crumbPoints: 2, lifeBonus: 50 };
  return makeBundle({ mazes: [makeMazeDef('stockroom', 1)], ...overrides, config: { ...config, ...(overrides.config ?? {}) } });
}

/**
 * Drives the stockroom run of `game` to its end the way a player would: straight down the shortest way to the middle with the
 * mice taken out of the picture (win), or head first into a mouse with one life left (lose). Returns every event produced.
 */
export function playMaze(game, { win = true } = {}) {
  const run = game.mazeRun;
  const maze = run.maze;
  const events = [];
  if (!win) {
    run.lives = 1;
    const first = maze.neighbours(maze.start.x, maze.start.y)[0];
    run.mice = [{ x: first.x, y: first.y, dir: first.dir, timer: 0 }];
    game.steerMaze(first.dir);
    events.push(...game.tickMaze(run.playerMs).events);
    return events;
  }
  run.mice = [];
  let guard = 0;
  while (!run.over && guard++ < 2000) {
    const { x, y } = run.player;
    const here = maze.distances(x, y);
    let target = null;
    for (let cy = 0; cy < maze.rows; cy += 1) {
      for (let cx = 0; cx < maze.cols; cx += 1) {
        if (maze.isChamber(cx, cy) && here[cy * maze.cols + cx] >= 0 && (!target || here[cy * maze.cols + cx] < here[target.y * maze.cols + target.x])) target = { x: cx, y: cy };
      }
    }
    const toTarget = maze.distances(target.x, target.y);
    const step = maze.neighbours(x, y).find((n) => toTarget[n.y * maze.cols + n.x] === toTarget[y * maze.cols + x] - 1);
    game.steerMaze(step.dir);
    events.push(...game.tickMaze(run.playerMs).events);
  }
  return events;
}

const ERRAND_NAMES = {
  wine: ['Merlot', 'Shiraz', 'Rioja', 'Malbec', 'Claret', 'Chianti', 'Riesling', 'Tempranillo', 'Sauternes', 'Muscadet', 'Bordeaux', 'Prosecco'],
  bread: ['Baguette', 'Ciabatta', 'Focaccia', 'Sourdough', 'Brioche', 'Pumpernickel', 'Bagel', 'Crumpet', 'Bannock', 'Challah', 'Naan', 'Pretzel'],
};

/** A self-contained errand (see data/shops/cheese-shop/errand-*.json): twelve products, plenty of excuses and every line group. */
export function makeErrandDef(id = 'wine', afterRound = 1, overrides = {}) {
  const names = ERRAND_NAMES[id] ?? ERRAND_NAMES.wine;
  const mk = (key, extra = '', n = 6) => Array.from({ length: n }, (_, i) => `${id} ${key} ${i + 1}${extra}`);
  return {
    version: 1,
    id,
    afterRound,
    required: 5,
    theme: { name: `${id} shop`, place: `${id.toUpperCase()} SHOP`, door: `${id.toUpperCase()} DOOR`, keeper: `MR ${id.toUpperCase()}`, label: `${id.toUpperCase()} RUN`, noun: { singular: id, plural: `${id}s` }, scene: id === 'bread' ? 'bakery' : 'wine' },
    categories: [id, `red ${id}`, `${id} product`],
    examples: [`${id}-0`, `${id}-1`, `${id}-2`, `${id}-3`],
    items: names.map((name, i) => ({ id: `${id}-${i}`, name, aliases: i === 0 ? [`${name} special`] : [], tier: (i % 3) + 1, country: 'Testland' })),
    excuses: Array.from({ length: 16 }, (_, i) => ({
      id: `${id[0]}-${i}`,
      premise: `${id}-premise-${i}`,
      level: (i % 4) + 1,
      ...(i < 3 ? { itemIds: [`${id}-${i}`] } : {}),
      text: `${id} excuse ${i} about {item}.`,
    })),
    lines: {
      send: mk('send', '', 4),
      arrive: mk('arrive'),
      intro: mk('intro', '', 3),
      ask: mk('ask'),
      unknown: mk('unknown', ' {input}'),
      category: mk('category', ' {input} {examples}'),
      wrongProduct: mk('wrongProduct', ' {input}'),
      repeat: mk('repeat', ' {item}'),
      confirm: mk('confirm', ' {input} {suggestion}'),
      confirmNo: mk('confirmNo'),
      sold: { 1: mk('sold1', ' {item}'), 2: mk('sold2', ' {item}'), 3: mk('sold3', ' {item}') },
      won: mk('won', ' {item} {points}'),
      back: mk('back'),
      welcome: mk('welcome', ' {item}'),
    },
    ...overrides,
  };
}

/** A bundle where a wine errand follows round 1 and a bread errand follows round 2 (errands pay 150). */
export function makeErrandBundle(overrides = {}) {
  const config = baseConfig();
  config.scoring = { ...config.scoring, errandPoints: 150 };
  return makeBundle({ errands: [makeErrandDef('wine', 1), makeErrandDef('bread', 2)], ...overrides, config: { ...config, ...(overrides.config ?? {}) } });
}

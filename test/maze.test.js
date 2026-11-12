import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Dir, Maze, MazeRun, TICK, generateMaze } from '../src/core/maze.js';
import { MazeDirector } from '../src/core/maze-trip.js';
import { pickRarePrize } from '../src/core/bonus.js';
import { scoreCrumbs, scoreMazeWin } from '../src/core/scoring.js';
import { Game, Phase } from '../src/core/game.js';
import { makeItems, makeMazeBundle, makeMazeDef, playMaze, seeded } from './fixtures.js';

const BIT = [1, 2, 4, 8];
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

/** A grid with every wall open, bar the edges listed as [x, y, dir] (each is closed from both sides). */
function gridMaze(cols, rows, closed = []) {
  const passages = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      for (let d = 0; d < 4; d += 1) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) passages[y * cols + x] |= BIT[d];
      }
    }
  }
  for (const [x, y, d] of closed) {
    passages[y * cols + x] &= ~BIT[d];
    passages[(y + DY[d]) * cols + x + DX[d]] &= ~BIT[(d + 2) % 4];
  }
  return new Maze(cols, rows, passages);
}

/** 8x6: ring 0 is the outside, the chamber is the 4x2 block in the middle, the entrance is (4, 5). */
const wallsAboveBottomRow = () => [0, 2, 3, 4, 5, 6, 7].map((x) => [x, 5, Dir.N]);

function newRun(maze, options = {}) {
  const run = new MazeRun(maze, seeded(3), { lives: 3, mice: 0, playerMs: 100, miceMs: 150, graceMs: 300, ...options });
  run.mice = [];
  return run;
}

/** Updates until the player has moved a cell (or the run ends); returns the events. */
function stepOnce(run) {
  const at = `${run.player.x},${run.player.y}`;
  const events = [];
  for (let i = 0; i < 100 && !run.over && `${run.player.x},${run.player.y}` === at; i += 1) events.push(...run.update(TICK));
  return events;
}

describe('maze generation', () => {
  test('every maze is connected, starts on the outer wall and has a fully open goal chamber', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const maze = generateMaze(seeded(seed), { cols: 20, rows: 12 });
      assert.ok(maze.connected, `seed ${seed}: a cell is cut off`);
      assert.equal(maze.ringAt(maze.start.x, maze.start.y), 0);
      assert.ok(maze.pathLength >= 40, `seed ${seed}: the way in is only ${maze.pathLength} steps`);
      for (let y = 0; y < maze.rows; y += 1) {
        for (let x = 0; x < maze.cols; x += 1) {
          if (!maze.isChamber(x, y)) continue;
          for (const n of maze.neighbours(x, y)) if (maze.isChamber(n.x, n.y)) assert.ok(maze.open(n.x, n.y, (n.dir + 2) % 4));
          if (maze.isChamber(x + 1, y)) assert.ok(maze.open(x, y, Dir.E), `seed ${seed}: the chamber is walled at ${x},${y}`);
        }
      }
    }
  });

  test('passages are always two-way', () => {
    const maze = generateMaze(seeded(9));
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        for (const n of maze.neighbours(x, y)) assert.ok(maze.open(n.x, n.y, (n.dir + 2) % 4), `one-way wall at ${x},${y}`);
      }
    }
  });

  test('the same seed builds the same maze and different seeds build different ones', () => {
    const a = generateMaze(seeded(5));
    const b = generateMaze(seeded(5));
    const c = generateMaze(seeded(6));
    assert.deepEqual([...a.passages], [...b.passages]);
    assert.notDeepEqual([...a.passages], [...c.passages]);
  });
});

describe('moving through the maze', () => {
  test('nothing moves until the first steer', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.update(2000);
    assert.deepEqual(run.player, { x: 4, y: 5 });
    assert.equal(run.started, false);
    run.steer(Dir.W);
    assert.equal(run.started, true);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 3, y: 5 });
  });

  test('walls stop the player and a blocked steer does not move them', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.steer(Dir.N);
    run.update(1000);
    assert.deepEqual(run.player, { x: 4, y: 5 });
    run.steer(Dir.W);
    for (let i = 0; i < 40; i += 1) run.update(250);
    assert.deepEqual(run.player, { x: 0, y: 5 }, 'runs until the corner and stops there');
  });

  test('a turn is queued and taken at the first opening, as in Pac-Man', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow().filter(([x]) => x !== 1)));
    run.steer(Dir.W);
    stepOnce(run);
    run.steer(Dir.N);
    stepOnce(run);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 1, y: 5 });
    stepOnce(run);
    assert.deepEqual(run.player, { x: 1, y: 4 });
  });

  test('crumbs are eaten once each, never on the entrance or in the chamber', () => {
    const maze = gridMaze(8, 6, wallsAboveBottomRow());
    const run = newRun(maze);
    assert.equal(run.crumbs[5 * 8 + 4], 0, 'no crumb on the entrance');
    for (let y = 0; y < 6; y += 1) for (let x = 0; x < 8; x += 1) if (maze.isChamber(x, y)) assert.equal(run.crumbs[y * 8 + x], 0);
    assert.equal(run.crumbsTotal, 48 - 8 - 1);
    run.steer(Dir.W);
    const events = [];
    for (let i = 0; i < 3; i += 1) events.push(...stepOnce(run));
    assert.deepEqual(events.filter((e) => e.type === 'crumb').map((e) => e.eaten), [1, 2, 3]);
    run.steer(Dir.E);
    for (let i = 0; i < 4; i += 1) events.push(...stepOnce(run));
    assert.equal(run.crumbsEaten, 4, 'only the crumb at the entrance side is new; the way back is bare');
    assert.equal(run.crumbs.reduce((a, b) => a + b, 0), run.crumbsTotal - run.crumbsEaten);
  });

  test('entering the goal chamber wins and ends the run', () => {
    const run = newRun(gridMaze(8, 6, [[0, 5, Dir.N]]));
    run.steer(Dir.N);
    const events = stepOnce(run);
    assert.deepEqual(run.player, { x: 4, y: 4 });
    assert.equal(run.result, null, 'ring 1 is not the chamber');
    events.push(...stepOnce(run));
    assert.equal(run.result, 'won');
    assert.ok(events.some((e) => e.type === 'won'));
    assert.equal(run.over, true);
    run.steer(Dir.W);
    assert.deepEqual(run.update(1000), [], 'a finished run stays finished');
  });

  test('pausing freezes everyone', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.steer(Dir.W);
    run.paused = true;
    run.update(1000);
    assert.deepEqual(run.player, { x: 4, y: 5 });
    run.paused = false;
    stepOnce(run);
    assert.deepEqual(run.player, { x: 3, y: 5 });
  });
});

describe('the mice', () => {
  test('they stay put until the player first steers', () => {
    const maze = generateMaze(seeded(2));
    const run = new MazeRun(maze, seeded(2), { mice: 3 });
    const before = run.mice.map((m) => `${m.x},${m.y}`);
    run.update(5000);
    assert.deepEqual(run.mice.map((m) => `${m.x},${m.y}`), before);
  });

  test('they patrol every corridor but never enter the goal chamber', () => {
    for (const seed of [1, 4, 7]) {
      const maze = generateMaze(seeded(seed));
      const run = new MazeRun(maze, seeded(seed), { mice: 3, lives: 1e9, graceMs: 0 });
      assert.equal(run.mice.length, 3);
      run.steer(Dir.N === 0 && !maze.open(maze.start.x, maze.start.y, Dir.N) ? Dir.S : Dir.N);
      const seen = new Set();
      for (let i = 0; i < 4000 && !run.over; i += 1) {
        run.update(TICK);
        for (const m of run.mice) {
          assert.ok(!maze.isChamber(m.x, m.y), `seed ${seed}: a mouse is in the chamber`);
          seen.add(`${m.x},${m.y}`);
        }
      }
      assert.ok(seen.size > 20, `seed ${seed}: the mice barely moved (${seen.size} cells)`);
    }
  });

  test('a bite costs a life, sends everyone back and gives the player a moment before they move again', () => {
    const maze = gridMaze(8, 6, wallsAboveBottomRow());
    const run = newRun(maze, { graceMs: 300 });
    run.steer(Dir.W);
    stepOnce(run);
    run.steer(Dir.W);
    stepOnce(run);
    const eaten = run.crumbsEaten;
    run.mice = [{ x: 1, y: 5, dir: Dir.E, timer: -10_000 }];
    const events = stepOnce(run);
    const bite = events.find((e) => e.type === 'caught');
    assert.ok(bite, 'caught');
    assert.equal(bite.lives, 2);
    assert.equal(run.lives, 2);
    assert.equal(run.result, null);
    assert.deepEqual(run.player, { x: 4, y: 5 }, 'back at the entrance');
    assert.equal(run.started, false);
    assert.equal(run.crumbsEaten, eaten + 1, 'crumbs already eaten stay eaten');
    run.steer(Dir.W);
    run.update(250);
    assert.deepEqual(run.player, { x: 4, y: 5 }, 'still frozen');
    run.update(TICK * 20);
    assert.notDeepEqual(run.player, { x: 4, y: 5 }, 'and then off again');
  });

  test('the last life ends the run as a loss', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()), { lives: 1 });
    run.mice = [{ x: 3, y: 5, dir: Dir.E, timer: -10_000 }];
    run.steer(Dir.W);
    const events = stepOnce(run);
    assert.equal(run.result, 'lost');
    assert.equal(run.lives, 0);
    assert.ok(events.some((e) => e.type === 'lost'));
    assert.equal(run.over, true);
  });
});

describe('scoring and the prize', () => {
  const scoring = { mazePoints: 200, crumbPoints: 2, lifeBonus: 50, tierBonus: { 1: 300, 2: 150, 3: 50 } };

  test('a win pays the flat award, the rarity bonus, each life left and each crumb', () => {
    assert.deepEqual(scoreMazeWin({ tier: 3, lives: 2, crumbs: 10 }, scoring), { base: 200, bonus: 50 + 100 + 20, total: 370 });
    assert.deepEqual(scoreMazeWin({ tier: 3, lives: 0, crumbs: 0 }, scoring), { base: 200, bonus: 50, total: 250 });
    assert.equal(scoreCrumbs(37, scoring), 74);
    assert.equal(scoreCrumbs(-3, scoring), 0);
  });

  test('the prize is a listed cheese the player has not had, else the rarest unused one', () => {
    const items = makeItems();
    const ids = ['casu-marzu', 'stinking-bishop', 'no-such-cheese'];
    const first = pickRarePrize(seeded(1), ids, items, new Set());
    assert.ok(['casu-marzu', 'stinking-bishop'].includes(first.id));
    const second = pickRarePrize(seeded(1), ids, items, new Set(['casu-marzu']));
    assert.equal(second.id, 'stinking-bishop');
    const used = new Set(['casu-marzu', 'stinking-bishop']);
    const fallback = pickRarePrize(seeded(1), ids, items, used);
    assert.equal(fallback.tier, 3);
    assert.ok(!used.has(fallback.id));
  });
});

describe('the maze director', () => {
  test('a trip is due once its round is cleared and only until it is done', () => {
    const director = new MazeDirector([makeMazeDef('stockroom', 3)], seeded(1));
    assert.equal(director.dueAfter(2), null);
    const trip = director.dueAfter(3);
    assert.equal(trip.id, 'stockroom');
    trip.done = true;
    assert.equal(director.dueAfter(4), null);
    director.reset();
    assert.equal(director.dueAfter(4)?.id, 'stockroom');
  });
});

describe('the stockroom inside a game', () => {
  const said = (events, kind) => events.filter((e) => e.type === 'say' && e.kind === kind);
  const of = (events, type) => events.filter((e) => e.type === type);

  function newGame(overrides = {}, seed = 1) {
    const game = new Game(makeMazeBundle(overrides), { rng: seeded(seed) });
    game.start();
    return game;
  }

  const fresh = (game) => game.bundle.items.filter((i) => !['casu-marzu', 'stinking-bishop'].includes(i.id) && !game.requestedIds.has(i.id)).map((i) => i.name);

  function enterMaze(game) {
    const names = fresh(game);
    for (let i = 0; i < game.required; i += 1) game.submit(names[i]);
    assert.equal(game.phase, Phase.ROUND_WON);
    const r = game.advance();
    assert.equal(r.state.phase, Phase.MAZE);
    return r;
  }

  test('the trip follows the round it is set after, with the send-off, arrival and rules spoken in order', () => {
    const game = newGame();
    const r = enterMaze(game);
    const order = r.events.map((e) => e.kind ?? e.type).filter((k) => ['mazeSend', 'mazeStart', 'mazeArrive', 'mazeIntro', 'maze'].includes(k));
    assert.deepEqual(order, ['mazeSend', 'mazeSend', 'mazeSend', 'mazeSend', 'mazeStart', 'mazeArrive', 'mazeIntro', 'mazeIntro', 'mazeIntro', 'maze']);
    assert.ok(said(r.events, 'mazeSend').every((e) => e.who === 'monger'));
    assert.ok(said(r.events, 'mazeIntro').every((e) => e.who === 'narrator'));
    assert.equal(r.events.at(-1).type, 'prompt');
    assert.equal(r.events.at(-1).kind, 'maze');
    assert.equal(of(r.events, 'mazeStart')[0].theme.label, 'STOCKROOM');
    assert.equal(game.round, 1, 'still round 1 while the player is in the stockroom');
  });

  test('the snapshot describes the run, and is null in the shop', () => {
    const game = newGame();
    assert.equal(game.snapshot().maze, null);
    enterMaze(game);
    const { maze } = game.snapshot();
    assert.equal(maze.id, 'stockroom');
    assert.equal(maze.lives, 3);
    assert.equal(maze.maxLives, 3);
    assert.equal(maze.crumbs, 0);
    assert.equal(maze.started, false);
    assert.ok(maze.crumbsTotal > 20);
  });

  test('typed text and ticks are ignored until the maze is entered, and steering is ignored outside it', () => {
    const game = newGame();
    assert.deepEqual(game.tickMaze(1000).events, []);
    game.steerMaze(Dir.N);
    assert.equal(game.mazeRun, null);
    enterMaze(game);
    assert.deepEqual(game.submit('Gouda').events, [], 'typing does nothing in the maze');
    assert.equal(game.phase, Phase.MAZE);
  });

  test('winning puts a rare cheese in the basket and the list, scores it, and is not a round', () => {
    const game = newGame();
    enterMaze(game);
    const before = game.score;
    const events = playMaze(game);
    assert.equal(game.phase, Phase.MAZE_WON);
    const end = of(events, 'mazeEnd')[0];
    assert.equal(end.won, true);
    assert.equal(end.lives, 3);
    assert.equal(end.treasure.tier, 3);
    const won = of(events, 'mazeWon')[0];
    assert.equal(won.base, 200);
    assert.equal(won.points, 200 + 50 + 3 * 50 + end.crumbs * 2);
    assert.equal(game.score, before + won.points);
    assert.equal(game.roundsCleared, 1, 'no extra round for a stockroom visit');
    assert.deepEqual(game.basket.at(-1), { id: end.treasure.id, name: end.treasure.name, tier: 3, round: 1, how: 'stockroom' });
    assert.equal(game.basket.length, 2, 'the round-1 cheese and the stockroom prize');
    assert.ok(game.requested.some((r) => r.id === end.treasure.id && r.maze === true));
    assert.ok(game.requestedIds.has(end.treasure.id));
    const narration = said(events, 'mazeWon')[0];
    assert.equal(narration.who, 'narrator');
    assert.ok(narration.text.includes(end.treasure.name));
    assert.equal(events.at(-1).kind, 'return');
  });

  test('coming back welcomes the player with the cheese and starts the next round, and the trip is not offered twice', () => {
    const game = newGame();
    enterMaze(game);
    playMaze(game);
    const prize = game.mazePrize;
    const r = game.returnFromMaze();
    assert.equal(r.state.phase, Phase.ASKING);
    assert.equal(r.state.round, 2);
    assert.equal(of(r.events, 'mazeReturn')[0].id, 'stockroom');
    assert.equal(said(r.events, 'mazeBack')[0].who, 'narrator');
    const welcome = said(r.events, 'mazeWelcome')[0];
    assert.equal(welcome.who, 'monger');
    assert.ok(welcome.text.includes(prize.name));
    assert.equal(r.state.maze, null);
    const names = fresh(game);
    for (let i = 0; i < game.required; i += 1) game.submit(names[i]);
    assert.equal(game.advance().state.phase, Phase.ASKING, 'round 2 is followed by round 3, not another stockroom');
  });

  test('pressing enter in the finished maze also returns to the shop', () => {
    const game = newGame();
    enterMaze(game);
    playMaze(game);
    assert.equal(game.submit('').state.round, 2);
  });

  test('the prize cannot be asked for again later: it is already on the list', () => {
    const game = newGame();
    enterMaze(game);
    playMaze(game);
    const prize = game.mazePrize;
    game.returnFromMaze();
    const r = game.submit(prize.name);
    assert.equal(said(r.events, 'repeat').length, 1, 'refused as already asked for');
    assert.equal(game.count, 0, 'it does not count towards the round');
  });

  test('a bite is reported with a caption that shows the lives left', () => {
    const game = newGame();
    enterMaze(game);
    const run = game.mazeRun;
    run.mice = [{ x: run.maze.neighbours(run.maze.start.x, run.maze.start.y)[0].x, y: run.maze.neighbours(run.maze.start.x, run.maze.start.y)[0].y, dir: 0, timer: -10_000 }];
    game.steerMaze(run.maze.neighbours(run.maze.start.x, run.maze.start.y)[0].dir);
    const r = game.tickMaze(run.playerMs);
    const bite = of(r.events, 'mazeCaught')[0];
    assert.equal(bite.lives, 2);
    assert.match(bite.text, /stockroom caught \d/);
    assert.equal(game.phase, Phase.MAZE, 'one bite does not end the trip');
    assert.equal(r.state.maze.lives, 2);
  });

  test('losing all three lives throws the player out: game over, crumbs scored, nothing in the basket', () => {
    const game = newGame();
    enterMaze(game);
    const before = game.score;
    const basket = game.basket.length;
    const events = playMaze(game, { win: false });
    assert.equal(game.phase, Phase.GAME_OVER);
    const end = of(events, 'mazeEnd')[0];
    assert.equal(end.won, false);
    assert.equal(game.score, before + end.points);
    assert.equal(game.basket.length, basket);
    assert.equal(said(events, 'mazeLose')[0].who, 'narrator');
    assert.equal(of(events, 'gameOver')[0].reason, 'maze');
    assert.equal(game.roundsCleared, 1);
    assert.equal(game.snapshot().maze, null);
  });

  test('without a stockroom file nothing changes', () => {
    const game = newGame({ mazes: [] });
    const names = fresh(game);
    for (let i = 0; i < game.required; i += 1) game.submit(names[i]);
    assert.equal(game.advance().state.phase, Phase.ASKING);
  });

  test('a new game starts with the stockroom due again', () => {
    const game = newGame();
    enterMaze(game);
    playMaze(game);
    game.returnFromMaze();
    game.start();
    const names = fresh(game);
    for (let i = 0; i < game.required; i += 1) game.submit(names[i]);
    assert.equal(game.advance().state.phase, Phase.MAZE);
  });
});

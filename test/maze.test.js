import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Dir, Maze, MazeRun, TICK, generateMaze } from '../src/core/maze.js';
import { MazeDirector } from '../src/core/maze-trip.js';
import { pickRarePrize } from '../src/core/bonus.js';
import { scoreCrumbs, scoreMazeWin } from '../src/core/scoring.js';
import { Game, Phase } from '../src/core/game.js';
import { firstMove, makeErrandDef, makeItems, makeMazeBundle, makeMazeDef, playMaze, seeded } from './fixtures.js';

const BIT = [1, 2, 4, 8];
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

/** A grid with every wall open, bar the edges listed as [x, y, dir] (each is closed from both sides), and any magic doors. */
function gridMaze(cols, rows, closed = [], warps = []) {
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
  return new Maze(cols, rows, passages, warps);
}

/** 8x6: ring 0 is the outside, the chamber is the 4x2 block in the middle, the entrance is (4, 5). */
const wallsAboveBottomRow = () => [0, 2, 3, 4, 5, 6, 7].map((x) => [x, 5, Dir.N]);

const sideTunnel = (y, id = 0) => ({ kind: 'tunnel', id, a: { x: 0, y, dir: Dir.W }, b: { x: 7, y, dir: Dir.E } });

function newRun(maze, options = {}) {
  const run = new MazeRun(maze, seeded(3), { lives: 3, mice: 0, playerMs: 100, miceMs: 150, graceMs: 300, ...options });
  run.mice = [];
  return run;
}

/** Lets go of everything and holds just `dir`. */
function go(run, dir) {
  run.releaseAll();
  run.hold(dir);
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
    assert.deepEqual(a.warps, b.warps);
    assert.notDeepEqual([...a.passages], [...c.passages]);
  });
});

describe('magic doors in a generated maze', () => {
  const mazes = Array.from({ length: 40 }, (_, i) => generateMaze(seeded(i + 1)));

  test('most mazes get several, and none are added when none are asked for', () => {
    assert.ok(mazes.reduce((n, m) => n + m.warps.length, 0) > 40);
    assert.ok(mazes.some((m) => m.warps.some((w) => w.kind === 'tunnel')));
    assert.ok(mazes.some((m) => m.warps.some((w) => w.kind === 'door')));
    assert.equal(generateMaze(seeded(3), { tunnels: 0, doors: 0 }).warps.length, 0);
    assert.ok(generateMaze(seeded(3), { tunnels: 0 }).warps.every((w) => w.kind === 'door'));
  });

  test('a tunnel is a gap in the outer wall, clear of the entrance, with a twin on the far side', () => {
    for (const maze of mazes) {
      for (const w of maze.warps.filter((x) => x.kind === 'tunnel')) {
        for (const end of [w.a, w.b]) {
          assert.equal(maze.ringAt(end.x, end.y), 0);
          assert.ok(maze.hasTunnel(end.x, end.y, end.dir));
          assert.equal(maze.open(end.x, end.y, end.dir), false, 'the gap is in the wall, not a passage');
        }
        if (w.a.dir === Dir.N) assert.ok(Math.abs(w.a.x - maze.start.x) >= 3, 'not next to the entrance');
      }
    }
  });

  test('a door is a dead end away from the entrance and the goal, a good walk from its twin', () => {
    for (const maze of mazes) {
      for (const w of maze.warps.filter((x) => x.kind === 'door')) {
        const far = maze.distances(w.a.x, w.a.y)[w.b.y * maze.cols + w.b.x];
        assert.ok(far >= 14, `twin doors only ${far} steps apart`);
        for (const end of [w.a, w.b]) {
          assert.equal(maze.neighbours(end.x, end.y).length, 1, 'a dead end, so no corridor is cut in two');
          assert.ok(!maze.isChamber(end.x, end.y));
          assert.ok(end.x !== maze.start.x || end.y !== maze.start.y);
          assert.ok(maze.isDoor(end.x, end.y));
        }
      }
    }
  });

  test('they are shortcuts, not a way round the maze: the cheese is still a long way off, and the mice can reach everything', () => {
    for (const maze of mazes) {
      assert.ok(maze.connected, 'every cell is reachable without a magic door');
      assert.ok(maze.routeLength >= 24, `the route is only ${maze.routeLength} steps`);
      assert.ok(maze.routeLength <= maze.pathLength);
    }
  });
});

describe('stepping through magic doors', () => {
  test('a tunnel leads out of one side and in on the other, heading the same way', () => {
    const maze = gridMaze(8, 6, [], [sideTunnel(2), { kind: 'tunnel', id: 1, a: { x: 3, y: 0, dir: Dir.N }, b: { x: 3, y: 5, dir: Dir.S } }]);
    assert.ok(maze.hasTunnel(0, 2, Dir.W) && maze.hasTunnel(7, 2, Dir.E));
    assert.equal(maze.hasTunnel(0, 3, Dir.W), false);
    assert.deepEqual(maze.step(0, 2, Dir.W), { x: 7, y: 2, dir: Dir.W, warp: { kind: 'tunnel', id: 0, from: { x: 0, y: 2 }, to: { x: 7, y: 2 } } });
    assert.deepEqual(maze.step(7, 2, Dir.E), { x: 0, y: 2, dir: Dir.E, warp: { kind: 'tunnel', id: 0, from: { x: 7, y: 2 }, to: { x: 0, y: 2 } } });
    assert.equal(maze.step(3, 0, Dir.N).y, 5);
    assert.equal(maze.step(3, 5, Dir.S).y, 0);
    assert.equal(maze.step(0, 3, Dir.W), null, 'the rest of the outer wall is solid');
    assert.deepEqual(maze.step(1, 1, Dir.E), { x: 2, y: 1, dir: Dir.E, warp: null });
  });

  test('stepping into a door cell comes out of its twin; the way out of a door is ordinary', () => {
    const maze = gridMaze(8, 6, [], [{ kind: 'door', id: 2, a: { x: 1, y: 1 }, b: { x: 6, y: 4 } }]);
    assert.ok(maze.isDoor(1, 1) && maze.isDoor(6, 4) && !maze.isDoor(2, 2));
    assert.deepEqual(maze.step(1, 2, Dir.N), { x: 6, y: 4, dir: Dir.N, warp: { kind: 'door', id: 2, from: { x: 1, y: 1 }, to: { x: 6, y: 4 } } });
    assert.deepEqual(maze.step(5, 4, Dir.E).warp?.to, { x: 1, y: 1 });
    assert.deepEqual(maze.step(6, 4, Dir.W), { x: 5, y: 4, dir: Dir.W, warp: null });
  });

  test('distances only use the doors when asked to', () => {
    const maze = gridMaze(8, 6, [], [sideTunnel(2)]);
    assert.equal(maze.distances(0, 2)[2 * 8 + 7], 7);
    assert.equal(maze.distances(0, 2, { warps: true })[2 * 8 + 7], 1);
    assert.equal(maze.pathLength, maze.routeLength, 'this tunnel does not shorten the way in');
    assert.ok(maze.connected);
  });
});

describe('moving through the maze', () => {
  test('nothing moves until a direction is first held', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.update(2000);
    assert.deepEqual(run.player, { x: 4, y: 5 });
    assert.equal(run.started, false);
    run.hold(Dir.W);
    assert.equal(run.started, true);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 3, y: 5 });
  });

  test('the customer walks while a key is held and stands still once it is let go', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.hold(Dir.W);
    stepOnce(run);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 2, y: 5 });
    run.release(Dir.W);
    run.update(2000);
    assert.deepEqual(run.player, { x: 2, y: 5 }, 'no key held: no movement');
    run.hold(Dir.E);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 3, y: 5 });
  });

  test('a quick tap that is let go before the next step is due is remembered for one step, and only one', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.hold(Dir.W);
    run.release(Dir.W);
    run.update(1000);
    assert.deepEqual(run.player, { x: 3, y: 5 }, 'a tap on its own is one step');
    run.hold(Dir.W);
    run.release(Dir.W);
    run.update(1000);
    assert.deepEqual(run.player, { x: 2, y: 5 }, 'and a second tap is a second step');
  });

  test('a tap into a wall is forgotten, not saved for later', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.hold(Dir.N);
    run.release(Dir.N);
    run.update(300);
    assert.equal(run.pending, null);
    assert.deepEqual(run.player, { x: 4, y: 5 });
  });

  test('walls stop the player and a blocked key does not move them', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.hold(Dir.N);
    run.update(1000);
    assert.deepEqual(run.player, { x: 4, y: 5 });
    go(run, Dir.W);
    for (let i = 0; i < 40; i += 1) run.update(250);
    assert.deepEqual(run.player, { x: 0, y: 5 }, 'runs until the corner and stops there');
  });

  test('holding along a corridor and tapping a side turn takes the turn at the first opening, as in Pac-Man', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow().filter(([x]) => x !== 1)));
    run.hold(Dir.W);
    stepOnce(run);
    run.hold(Dir.N);
    stepOnce(run);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 1, y: 5 });
    stepOnce(run);
    assert.deepEqual(run.player, { x: 1, y: 4 });
  });

  test('the latest key held wins, and letting it go falls back to the one still down', () => {
    const run = newRun(gridMaze(8, 6));
    run.hold(Dir.W);
    stepOnce(run);
    run.hold(Dir.N);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 3, y: 4 });
    run.release(Dir.N);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 2, y: 4 });
    assert.deepEqual(run.held, [Dir.W]);
  });

  test('crumbs are eaten once each, never on the entrance or in the chamber', () => {
    const maze = gridMaze(8, 6, wallsAboveBottomRow());
    const run = newRun(maze);
    assert.equal(run.crumbs[5 * 8 + 4], 0, 'no crumb on the entrance');
    for (let y = 0; y < 6; y += 1) for (let x = 0; x < 8; x += 1) if (maze.isChamber(x, y)) assert.equal(run.crumbs[y * 8 + x], 0);
    assert.equal(run.crumbsTotal, 48 - 8 - 1);
    go(run, Dir.W);
    const events = [];
    for (let i = 0; i < 3; i += 1) events.push(...stepOnce(run));
    assert.deepEqual(events.filter((e) => e.type === 'crumb').map((e) => e.eaten), [1, 2, 3]);
    go(run, Dir.E);
    for (let i = 0; i < 4; i += 1) events.push(...stepOnce(run));
    assert.equal(run.crumbsEaten, 4, 'only the crumb at the entrance side is new; the way back is bare');
    assert.equal(run.crumbs.reduce((a, b) => a + b, 0), run.crumbsTotal - run.crumbsEaten);
  });

  test('entering the goal chamber wins and ends the run', () => {
    const run = newRun(gridMaze(8, 6, [[0, 5, Dir.N]]));
    run.hold(Dir.N);
    const events = stepOnce(run);
    assert.deepEqual(run.player, { x: 4, y: 4 });
    assert.equal(run.result, null, 'ring 1 is not the chamber');
    events.push(...stepOnce(run));
    assert.equal(run.result, 'won');
    assert.ok(events.some((e) => e.type === 'won'));
    assert.equal(run.over, true);
    run.hold(Dir.W);
    assert.deepEqual(run.update(1000), [], 'a finished run stays finished');
  });

  test('pausing freezes everyone, and letting go of everything leaves the customer standing', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()));
    run.hold(Dir.W);
    run.paused = true;
    run.update(1000);
    assert.deepEqual(run.player, { x: 4, y: 5 });
    run.paused = false;
    stepOnce(run);
    assert.deepEqual(run.player, { x: 3, y: 5 });
    run.releaseAll();
    run.update(1000);
    assert.deepEqual(run.player, { x: 3, y: 5 });
  });
});

describe('walking through magic doors', () => {
  test('a tunnel in the outer wall carries the customer across and on in the same direction', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow(), [sideTunnel(5)]));
    run.hold(Dir.W);
    const events = [];
    for (let i = 0; i < 5; i += 1) events.push(...stepOnce(run));
    assert.deepEqual(run.player, { x: 7, y: 5 });
    const warps = events.filter((e) => e.type === 'warp');
    assert.equal(warps.length, 1);
    assert.deepEqual([warps[0].kind, warps[0].id, warps[0].from, warps[0].to], ['tunnel', 0, { x: 0, y: 5 }, { x: 7, y: 5 }]);
    stepOnce(run);
    assert.deepEqual(run.player, { x: 6, y: 5 }, 'still heading west');
  });

  test('a door at a dead end sends the customer to its twin, and neither door holds a crumb', () => {
    const maze = gridMaze(8, 6, wallsAboveBottomRow(), [{ kind: 'door', id: 3, a: { x: 2, y: 5 }, b: { x: 6, y: 5 } }]);
    const run = newRun(maze);
    assert.equal(run.crumbsTotal, 48 - 8 - 1 - 2);
    assert.equal(run.crumbs[5 * 8 + 2] + run.crumbs[5 * 8 + 6], 0);
    run.hold(Dir.W);
    const events = [...stepOnce(run), ...stepOnce(run)];
    assert.deepEqual(run.player, { x: 6, y: 5 });
    assert.deepEqual(events.find((e) => e.type === 'warp'), { type: 'warp', kind: 'door', id: 3, from: { x: 2, y: 5 }, to: { x: 6, y: 5 } });
    assert.equal(run.crumbsEaten, 1, 'only the crumb before the door');
  });

  test('a mouse cannot use them: it walks to the next cell like any other', () => {
    const maze = gridMaze(8, 6, wallsAboveBottomRow(), [sideTunnel(5), { kind: 'door', id: 1, a: { x: 2, y: 5 }, b: { x: 6, y: 3 } }]);
    const run = newRun(maze, { lives: 99 });
    run.hold(Dir.N);
    run.mice = [{ x: 3, y: 5, dir: Dir.W, timer: 0 }];
    const seen = [];
    for (let i = 0; i < 3; i += 1) {
      run.update(150);
      seen.push(`${run.mice[0].x},${run.mice[0].y}`);
    }
    assert.deepEqual(seen, ['2,5', '1,5', '0,5'], 'through the door cell, not to its twin');
    run.update(150);
    assert.equal(run.mice[0].x, 1, 'at the tunnel it turns round instead of coming out the other side');
  });
});

describe('the mice', () => {
  test('they stay put until the player first holds a direction', () => {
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
      run.hold(Dir.N);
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
    run.hold(Dir.W);
    stepOnce(run);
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
    assert.equal(run.started, true, 'the key is still down, so they are ready to go');
    assert.equal(run.crumbsEaten, eaten + 1, 'crumbs already eaten stay eaten');
    run.update(250);
    assert.deepEqual(run.player, { x: 4, y: 5 }, 'still frozen');
    run.update(TICK * 20);
    assert.notDeepEqual(run.player, { x: 4, y: 5 }, 'and then off again');
  });

  test('a bite while no key is down leaves the customer standing until one is', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()), { graceMs: 300 });
    run.hold(Dir.W);
    stepOnce(run);
    stepOnce(run);
    run.release(Dir.W);
    run.mice = [{ x: 1, y: 5, dir: Dir.E, timer: 0 }];
    run.update(300);
    assert.equal(run.lives, 2);
    assert.deepEqual(run.player, { x: 4, y: 5 });
    assert.equal(run.started, false);
    run.update(2000);
    assert.deepEqual(run.player, { x: 4, y: 5 });
  });

  test('the last life ends the run as a loss', () => {
    const run = newRun(gridMaze(8, 6, wallsAboveBottomRow()), { lives: 1 });
    run.mice = [{ x: 3, y: 5, dir: Dir.E, timer: -10_000 }];
    run.hold(Dir.W);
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

  test('startAtTrip drops the player straight into the stockroom, with the earlier errands already out of the way', () => {
    const game = new Game(makeMazeBundle({ errands: [makeErrandDef('wine', 1), makeErrandDef('bread', 2)], mazes: [makeMazeDef('stockroom', 3)] }), { rng: seeded(1) });
    const r = game.startAtTrip('maze');
    assert.equal(r.state.phase, Phase.MAZE);
    assert.equal(r.state.round, 3);
    assert.equal(of(r.events, 'mazeStart')[0].id, 'stockroom');
    assert.equal(r.events.at(-1).kind, 'maze');
    assert.equal(game.errands.errands.every((e) => e.done), true);
    assert.equal(game.startAtTrip('stockroom').state.phase, Phase.MAZE, 'the trip id works as well as the maze alias');
  });

  test('startAtTrip can start at an errand, skipping only the trips before it, and rejects unknown ids', () => {
    const game = new Game(makeMazeBundle({ errands: [makeErrandDef('wine', 1), makeErrandDef('bread', 2)], mazes: [makeMazeDef('stockroom', 3)] }), { rng: seeded(1) });
    const r = game.startAtTrip('bread');
    assert.equal(r.state.phase, Phase.ERRAND);
    assert.equal(of(r.events, 'errandStart')[0].id, 'bread');
    assert.deepEqual(game.errands.errands.map((e) => e.done), [true, false]);
    assert.equal(game.mazes.trips[0].done, false, 'a later trip is still to come');
    assert.equal(game.startAtTrip('nowhere'), null);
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

  test('typed text and ticks are ignored until the maze is entered, and holding a direction is ignored outside it', () => {
    const game = newGame();
    assert.deepEqual(game.tickMaze(1000).events, []);
    game.holdMaze(Dir.N);
    game.releaseMaze(Dir.N);
    game.releaseMazeAll();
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
    const first = firstMove(run.maze);
    run.mice = [{ x: first.x, y: first.y, dir: 0, timer: -10_000 }];
    game.holdMaze(first.dir);
    const r = game.tickMaze(run.playerMs);
    const bite = of(r.events, 'mazeCaught')[0];
    assert.equal(bite.lives, 2);
    assert.match(bite.text, /stockroom caught \d/);
    assert.equal(game.phase, Phase.MAZE, 'one bite does not end the trip');
    assert.equal(r.state.maze.lives, 2);
  });

  test('walking through a magic door is reported, with the kind, the door and where it came out', () => {
    const big = makeMazeDef('stockroom', 1, { maze: { cols: 20, rows: 12, gaps: 2, blockers: 2, tunnels: 2, doors: 2, tries: 40 } });
    const game = newGame({ mazes: [big] });
    enterMaze(game);
    const run = game.mazeRun;
    run.mice = [];
    const tunnel = run.maze.warps.find((w) => w.kind === 'tunnel');
    assert.ok(tunnel, 'the fixture maze gets a tunnel');
    run.player.x = tunnel.a.x;
    run.player.y = tunnel.a.y;
    game.holdMaze(tunnel.a.dir);
    const warp = of(game.tickMaze(TICK).events, 'mazeWarp')[0];
    assert.ok(warp, 'reported');
    assert.deepEqual([warp.kind, warp.id], ['tunnel', tunnel.id]);
    assert.deepEqual(warp.from, { x: tunnel.a.x, y: tunnel.a.y });
    assert.deepEqual(warp.to, { x: tunnel.b.x, y: tunnel.b.y });
    assert.deepEqual(run.player, { x: tunnel.b.x, y: tunnel.b.y });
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

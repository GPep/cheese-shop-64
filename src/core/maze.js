// The stockroom maze: a concentric labyrinth in the style of the 8-bit arcade mazes, a nest of rectangular
// corridors with a goal chamber at the centre. Pure logic (no DOM, no timers): the UI calls update(ms) each frame.
import { randInt, shuffle } from './rng.js';

/** Directions, clockwise from north. */
export const Dir = Object.freeze({ N: 0, E: 1, S: 2, W: 3 });
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const BIT = [1, 2, 4, 8];
const OPPOSITE = [2, 3, 0, 1];

export const DEFAULT_MAZE = Object.freeze({ cols: 20, rows: 12, gaps: 2, blockers: 2, tries: 40 });
export const DEFAULT_RUN = Object.freeze({ lives: 3, mice: 3, playerMs: 130, miceMs: 200, graceMs: 1100, spawnDistance: 12 });

/** Simulation step in ms. update() advances in whole ticks so the result does not depend on the frame rate. */
export const TICK = 10;

export class Maze {
  /** @param {Uint8Array} passages per cell, a bitmask of the open sides (N=1, E=2, S=4, W=8) */
  constructor(cols, rows, passages) {
    this.cols = cols;
    this.rows = rows;
    this.passages = passages;
    this.innermost = Math.max(...Array.from({ length: cols * rows }, (_, i) => this.ringAt(i % cols, Math.floor(i / cols))));
    this.start = { x: Math.floor(cols / 2), y: rows - 1 };
  }

  /** Which concentric ring a cell is on: 0 is the outer wall, the highest number is the goal chamber. */
  ringAt(x, y) {
    return Math.min(x, y, this.cols - 1 - x, this.rows - 1 - y);
  }

  isChamber(x, y) {
    return this.ringAt(x, y) === this.innermost;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  /** Can you walk from (x, y) one step in `dir`? */
  open(x, y, dir) {
    return this.inside(x, y) && (this.passages[y * this.cols + x] & BIT[dir]) !== 0;
  }

  neighbours(x, y) {
    const out = [];
    for (let dir = 0; dir < 4; dir += 1) if (this.open(x, y, dir)) out.push({ dir, x: x + DX[dir], y: y + DY[dir] });
    return out;
  }

  /** Steps from (x, y) to every cell, or -1 where it cannot be reached. Index is y * cols + x. */
  distances(x, y) {
    const dist = new Int16Array(this.cols * this.rows).fill(-1);
    dist[y * this.cols + x] = 0;
    const queue = [[x, y]];
    for (let head = 0; head < queue.length; head += 1) {
      const [cx, cy] = queue[head];
      for (const n of this.neighbours(cx, cy)) {
        const at = n.y * this.cols + n.x;
        if (dist[at] === -1) {
          dist[at] = dist[cy * this.cols + cx] + 1;
          queue.push([n.x, n.y]);
        }
      }
    }
    return dist;
  }

  /** Every cell can be reached from the start. */
  get connected() {
    return !this.distances(this.start.x, this.start.y).includes(-1);
  }

  /** Steps from the start to the nearest cell of the goal chamber, or -1. */
  get pathLength() {
    const dist = this.distances(this.start.x, this.start.y);
    let best = -1;
    for (let y = 0; y < this.rows; y += 1) {
      for (let x = 0; x < this.cols; x += 1) {
        const d = dist[y * this.cols + x];
        if (this.isChamber(x, y) && d >= 0 && (best < 0 || d < best)) best = d;
      }
    }
    return best;
  }
}

/**
 * Builds one candidate: every ring is a loop of corridor with up to `blockers` of its links walled off, and each
 * pair of neighbouring rings is joined by 1..`gaps` doorways. The goal chamber (the innermost ring) is fully open.
 */
function build(rng, cols, rows, gaps, blockers) {
  const passages = new Uint8Array(cols * rows);
  const shape = new Maze(cols, rows, passages);
  const link = (x, y, d) => {
    passages[y * cols + x] |= BIT[d];
    passages[(y + DY[d]) * cols + x + DX[d]] |= BIT[OPPOSITE[d]];
  };
  const along = new Map();
  const across = new Map();
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const ring = shape.ringAt(x, y);
      for (let d = 0; d < 4; d += 1) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (!shape.inside(nx, ny)) continue;
        const nring = shape.ringAt(nx, ny);
        // each corridor link is listed once (east and south), each doorway candidate from the outer side only
        if (nring === ring && (d === Dir.E || d === Dir.S)) along.set(ring, [...(along.get(ring) ?? []), { x, y, d }]);
        if (nring === ring + 1) across.set(ring, [...(across.get(ring) ?? []), { x, y, d }]);
      }
    }
  }

  for (const [ring, links] of along) {
    const walled = new Set();
    if (ring < shape.innermost) {
      const count = randInt(rng, blockers + 1);
      for (const link2 of shuffle(rng, links).slice(0, count)) walled.add(link2);
    }
    for (const l of links) if (!walled.has(l)) link(l.x, l.y, l.d);
  }
  for (const [ring, options] of across) {
    const chosen = [];
    const want = 1 + randInt(rng, gaps);
    // keep a boundary's doorways apart when there is room, so each one is a real choice
    for (const option of shuffle(rng, options)) {
      if (chosen.length >= want) break;
      if (chosen.every((c) => Math.abs(c.x - option.x) + Math.abs(c.y - option.y) > 3)) chosen.push(option);
    }
    for (const c of chosen) link(c.x, c.y, c.d);
  }
  return new Maze(cols, rows, passages);
}

/**
 * A random concentric maze. Several candidates are built and the most winding connected one is kept, so every
 * cell can be reached but the way to the middle is never a straight run. Falls back to a plain one with no walled links.
 */
export function generateMaze(rng, options = {}) {
  const { cols, rows, gaps, blockers, tries } = { ...DEFAULT_MAZE, ...options };
  let best = null;
  for (let i = 0; i < tries; i += 1) {
    const candidate = build(rng, cols, rows, gaps, blockers);
    if (!candidate.connected) continue;
    if (!best || candidate.pathLength > best.pathLength) best = candidate;
  }
  return best ?? build(rng, cols, rows, gaps, 0);
}

/** One attempt at the maze: a customer, some mice, a trail of crumbs and a number of lives. */
export class MazeRun {
  /**
   * @param {Maze} maze
   * @param {() => number} rng
   * @param {{lives?: number, mice?: number, playerMs?: number, miceMs?: number, graceMs?: number, spawnDistance?: number}} options
   */
  constructor(maze, rng, options = {}) {
    const o = { ...DEFAULT_RUN, ...options };
    this.maze = maze;
    this.rng = rng;
    this.playerMs = o.playerMs;
    this.miceMs = o.miceMs;
    this.graceMs = o.graceMs;
    this.maxLives = o.lives;
    this.lives = o.lives;
    this.result = null;
    this.paused = false;
    this.leftover = 0;

    this.crumbs = new Uint8Array(maze.cols * maze.rows);
    this.crumbsTotal = 0;
    this.crumbsEaten = 0;
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        const atStart = x === maze.start.x && y === maze.start.y;
        if (!atStart && !maze.isChamber(x, y)) {
          this.crumbs[y * maze.cols + x] = 1;
          this.crumbsTotal += 1;
        }
      }
    }

    this.spawns = this.#chooseSpawns(o.mice, o.spawnDistance);
    this.mice = this.spawns.map((s) => ({ ...s, timer: randInt(rng, this.miceMs) }));
    this.#placeEveryone();
  }

  #chooseSpawns(count, minDistance) {
    const { maze, rng } = this;
    const dist = maze.distances(maze.start.x, maze.start.y);
    const cells = [];
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        if (!maze.isChamber(x, y) && dist[y * maze.cols + x] >= 0) cells.push({ x, y, d: dist[y * maze.cols + x] });
      }
    }
    // far from the entrance and from each other; relax the distance if the maze is too small for it
    const chosen = [];
    for (const floor of [minDistance, Math.floor(minDistance / 2), 0]) {
      for (const cell of shuffle(rng, cells)) {
        if (chosen.length >= count) break;
        if (cell.d < floor || chosen.some((c) => c.x === cell.x && c.y === cell.y)) continue;
        if (chosen.some((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) < 4) && floor > 0) continue;
        const exits = maze.neighbours(cell.x, cell.y).filter((n) => !maze.isChamber(n.x, n.y));
        if (exits.length === 0) continue;
        chosen.push({ x: cell.x, y: cell.y, dir: exits[randInt(rng, exits.length)].dir });
      }
    }
    return chosen;
  }

  /** Customer at the entrance, mice at their posts; nothing moves until the player steers. */
  #placeEveryone() {
    this.player = { ...this.maze.start };
    this.dir = null;
    this.want = null;
    this.playerTimer = this.playerMs;
    this.started = false;
    this.freeze = 0;
    this.mice.forEach((m, i) => Object.assign(m, this.spawns[i], { timer: randInt(this.rng, this.miceMs) }));
  }

  /** Queue a turn (a Dir value). It happens at the first junction where it is possible, as in Pac-Man. */
  steer(dir) {
    if (this.result || !Number.isInteger(dir) || dir < 0 || dir > 3) return;
    this.want = dir;
    this.started = true;
  }

  get over() {
    return this.result !== null;
  }

  /** Advances the simulation by `ms` and returns what happened: { type: 'crumb' | 'caught' | 'won' | 'lost', ... }. */
  update(ms) {
    const events = [];
    if (this.result || this.paused) return events;
    this.leftover = Math.min(this.leftover + ms, 250);
    while (this.leftover >= TICK && !this.result) {
      this.leftover -= TICK;
      if (this.freeze > 0) {
        this.freeze = Math.max(0, this.freeze - TICK);
        continue;
      }
      if (!this.started) continue;
      this.playerTimer += TICK;
      if (this.playerTimer >= this.playerMs) {
        if (this.#stepPlayer(events)) this.playerTimer -= this.playerMs;
        else this.playerTimer = this.playerMs;
      }
      for (let i = 0; i < this.mice.length && !this.result && this.freeze === 0; i += 1) {
        const mouse = this.mice[i];
        mouse.timer += TICK;
        if (mouse.timer >= this.miceMs) {
          mouse.timer -= this.miceMs;
          this.#stepMouse(mouse, i, events);
        }
      }
    }
    return events;
  }

  #stepPlayer(events) {
    const { maze, player } = this;
    if (this.want !== null && maze.open(player.x, player.y, this.want)) this.dir = this.want;
    if (this.dir === null || !maze.open(player.x, player.y, this.dir)) return false;
    player.x += DX[this.dir];
    player.y += DY[this.dir];
    const at = player.y * maze.cols + player.x;
    if (this.crumbs[at]) {
      this.crumbs[at] = 0;
      this.crumbsEaten += 1;
      events.push({ type: 'crumb', x: player.x, y: player.y, eaten: this.crumbsEaten });
    }
    const hit = this.mice.findIndex((m) => m.x === player.x && m.y === player.y);
    if (hit >= 0) this.#caught(hit, events);
    else if (maze.isChamber(player.x, player.y)) {
      this.result = 'won';
      events.push({ type: 'won', x: player.x, y: player.y });
    }
    return true;
  }

  /** A mouse keeps going round its corridor, picking a way at a junction; it turns back only at a dead end. */
  #stepMouse(mouse, index, events) {
    const { maze, player } = this;
    const exits = maze.neighbours(mouse.x, mouse.y).filter((n) => !maze.isChamber(n.x, n.y));
    const onward = exits.filter((n) => n.dir !== OPPOSITE[mouse.dir]);
    const choice = onward.length > 0 ? onward[randInt(this.rng, onward.length)] : exits.find((n) => n.dir === OPPOSITE[mouse.dir]) ?? exits[0];
    if (!choice) return;
    mouse.x = choice.x;
    mouse.y = choice.y;
    mouse.dir = choice.dir;
    if (mouse.x === player.x && mouse.y === player.y) this.#caught(index, events);
  }

  #caught(mouseIndex, events) {
    this.lives -= 1;
    const { x, y } = this.player;
    events.push({ type: 'caught', lives: this.lives, mouse: mouseIndex, x, y });
    if (this.lives <= 0) {
      this.result = 'lost';
      events.push({ type: 'lost' });
      return;
    }
    this.#placeEveryone();
    this.freeze = this.graceMs;
  }
}

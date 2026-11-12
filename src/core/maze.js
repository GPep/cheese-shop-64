// The stockroom maze: a concentric labyrinth in the style of the 8-bit arcade mazes, a nest of rectangular
// corridors with a goal chamber at the centre. Pure logic (no DOM, no timers): the UI calls update(ms) each frame.
import { randInt, shuffle } from './rng.js';

/** Directions, clockwise from north. */
export const Dir = Object.freeze({ N: 0, E: 1, S: 2, W: 3 });
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const BIT = [1, 2, 4, 8];
const OPPOSITE = [2, 3, 0, 1];

export const DEFAULT_MAZE = Object.freeze({ cols: 20, rows: 12, gaps: 2, blockers: 2, tunnels: 2, doors: 2, tries: 40 });
export const DEFAULT_RUN = Object.freeze({ lives: 4, mice: 2, playerMs: 110, miceMs: 260, graceMs: 1100, spawnDistance: 12 });

/** Simulation step in ms. update() advances in whole ticks so the result does not depend on the frame rate. */
export const TICK = 10;

/** Magic doors are only added where they stay a shortcut, not a short cut to the cheese: the route must keep this share of the plain path. */
const ROUTE_RATIO = 0.6;
const ROUTE_FLOOR = 24;
/** A pair of doors must be at least this far apart on foot, or it saves nothing. */
const DOOR_GAP = 14;

/**
 * A pair of magic doors. A tunnel is a gap in the outer wall, as in Pac-Man: walking out through side `dir` of
 * the cell `a` brings you in through side `dir` of `b`, and the other way round. A door is a dead-end cell
 * that sends you to its twin when you step in. Mice are too big for either.
 * @typedef {{kind: 'tunnel', id: number, a: {x: number, y: number, dir: number}, b: {x: number, y: number, dir: number}}
 *   | {kind: 'door', id: number, a: {x: number, y: number}, b: {x: number, y: number}}} Warp
 */

export class Maze {
  /**
   * @param {Uint8Array} passages per cell, a bitmask of the open sides (N=1, E=2, S=4, W=8)
   * @param {Warp[]} [warps]
   */
  constructor(cols, rows, passages, warps = []) {
    this.cols = cols;
    this.rows = rows;
    this.passages = passages;
    this.warps = warps;
    this.innermost = Math.max(...Array.from({ length: cols * rows }, (_, i) => this.ringAt(i % cols, Math.floor(i / cols))));
    this.start = { x: Math.floor(cols / 2), y: rows - 1 };
    this.tunnelAt = new Map();
    this.doorAt = new Map();
    for (const w of warps) {
      if (w.kind === 'tunnel') {
        this.tunnelAt.set(this.#edge(w.a.x, w.a.y, w.a.dir), { x: w.b.x, y: w.b.y, travel: OPPOSITE[w.b.dir], id: w.id });
        this.tunnelAt.set(this.#edge(w.b.x, w.b.y, w.b.dir), { x: w.a.x, y: w.a.y, travel: OPPOSITE[w.a.dir], id: w.id });
      } else {
        this.doorAt.set(w.a.y * cols + w.a.x, { x: w.b.x, y: w.b.y, id: w.id });
        this.doorAt.set(w.b.y * cols + w.b.x, { x: w.a.x, y: w.a.y, id: w.id });
      }
    }
  }

  #edge(x, y, dir) {
    return (y * this.cols + x) * 4 + dir;
  }

  /** True where the outer wall has a tunnel (a magic door) on side `dir` of cell (x, y). */
  hasTunnel(x, y, dir) {
    return this.tunnelAt.has(this.#edge(x, y, dir));
  }

  /** True for the cells that are a door: you never stand on one except by arriving from its twin. */
  isDoor(x, y) {
    return this.doorAt.has(y * this.cols + x);
  }

  /**
   * Where does a step from (x, y) in `dir` take you? Null if a wall is in the way, otherwise the cell you end up in,
   * the direction you are then heading in, and the magic door you went through, if any.
   * @returns {{x: number, y: number, dir: number, warp: {kind: string, id: number, from: {x: number, y: number}, to: {x: number, y: number}} | null} | null}
   */
  step(x, y, dir) {
    const tunnel = this.tunnelAt.get(this.#edge(x, y, dir));
    if (tunnel) return { x: tunnel.x, y: tunnel.y, dir: tunnel.travel, warp: { kind: 'tunnel', id: tunnel.id, from: { x, y }, to: { x: tunnel.x, y: tunnel.y } } };
    if (!this.open(x, y, dir)) return null;
    const nx = x + DX[dir];
    const ny = y + DY[dir];
    const door = this.doorAt.get(ny * this.cols + nx);
    if (door) return { x: door.x, y: door.y, dir, warp: { kind: 'door', id: door.id, from: { x: nx, y: ny }, to: { x: door.x, y: door.y } } };
    return { x: nx, y: ny, dir, warp: null };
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

  /**
   * Steps from (x, y) to every cell, or -1 where it cannot be reached. Index is y * cols + x.
   * By default only passages count (the mice's view); with `warps` the magic doors are used as well (the customer's).
   */
  distances(x, y, { warps = false } = {}) {
    const dist = new Int16Array(this.cols * this.rows).fill(-1);
    dist[y * this.cols + x] = 0;
    const queue = [[x, y]];
    for (let head = 0; head < queue.length; head += 1) {
      const [cx, cy] = queue[head];
      const next = warps
        ? [0, 1, 2, 3].map((dir) => this.step(cx, cy, dir)).filter(Boolean)
        : this.neighbours(cx, cy);
      for (const n of next) {
        const at = n.y * this.cols + n.x;
        if (dist[at] === -1) {
          dist[at] = dist[cy * this.cols + cx] + 1;
          queue.push([n.x, n.y]);
        }
      }
    }
    return dist;
  }

  /** Every cell can be reached from the start without using a magic door, so the mice can get anywhere. */
  get connected() {
    return !this.distances(this.start.x, this.start.y).includes(-1);
  }

  #toChamber(dist) {
    let best = -1;
    for (let y = 0; y < this.rows; y += 1) {
      for (let x = 0; x < this.cols; x += 1) {
        const d = dist[y * this.cols + x];
        if (this.isChamber(x, y) && d >= 0 && (best < 0 || d < best)) best = d;
      }
    }
    return best;
  }

  /** Steps from the start to the nearest cell of the goal chamber on foot, or -1. */
  get pathLength() {
    return this.#toChamber(this.distances(this.start.x, this.start.y));
  }

  /** Steps from the start to the nearest cell of the goal chamber using the magic doors, or -1. */
  get routeLength() {
    return this.#toChamber(this.distances(this.start.x, this.start.y, { warps: true }));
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

/** Dead-end cells outside the goal chamber and the entrance: the only places a door can go without cutting a corridor. */
function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const atStart = x === maze.start.x && y === maze.start.y;
      if (!atStart && !maze.isChamber(x, y) && maze.neighbours(x, y).length === 1) out.push({ x, y });
    }
  }
  return out;
}

/** Up to `count` tunnels through the outer wall: one side to side and one top to bottom, kept clear of the entrance. */
function pickTunnels(rng, maze, count) {
  const { cols, rows, start } = maze;
  const options = [];
  if (rows >= 5) {
    const y = 2 + randInt(rng, rows - 4);
    options.push({ kind: 'tunnel', a: { x: 0, y, dir: Dir.W }, b: { x: cols - 1, y, dir: Dir.E } });
  }
  const columns = [];
  for (let x = 2; x < cols - 2; x += 1) if (Math.abs(x - start.x) >= 3) columns.push(x);
  if (columns.length > 0) {
    const x = columns[randInt(rng, columns.length)];
    options.push({ kind: 'tunnel', a: { x, y: 0, dir: Dir.N }, b: { x, y: rows - 1, dir: Dir.S } });
  }
  return shuffle(rng, options).slice(0, count);
}

/** Up to `count` pairs of door cells at dead ends that are a long way apart on foot, away from each other and from the tunnels. */
function pickDoors(rng, maze, ends, count, taken) {
  const apart = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= 3;
  const used = [...taken];
  const pairs = [];
  for (const a of shuffle(rng, ends)) {
    if (pairs.length >= count) break;
    if (!used.every((u) => apart(u, a))) continue;
    const dist = maze.distances(a.x, a.y);
    const partner = shuffle(rng, ends).find((b) => used.every((u) => apart(u, b)) && apart(a, b) && dist[b.y * maze.cols + b.x] >= DOOR_GAP);
    if (!partner) continue;
    pairs.push({ kind: 'door', a, b: partner });
    used.push(a, partner);
  }
  return pairs;
}

/** Adds the magic doors to a finished maze, dropping some if they would make the way to the cheese too short. */
function addWarps(rng, base, tunnels, doors) {
  if (tunnels <= 0 && doors <= 0) return base;
  const ends = deadEnds(base);
  const path = base.pathLength;
  const target = Math.min(path, Math.max(ROUTE_FLOOR, Math.ceil(path * ROUTE_RATIO)));
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const fewer = Math.floor(attempt / 8);
    const chosen = pickTunnels(rng, base, Math.max(0, tunnels - fewer));
    const pairs = pickDoors(rng, base, ends, Math.max(0, doors - fewer), chosen.flatMap((w) => [w.a, w.b]));
    const warps = [...chosen, ...pairs].map((w, id) => ({ ...w, id }));
    const maze = new Maze(base.cols, base.rows, base.passages, warps);
    if (maze.routeLength >= target) return maze;
  }
  return base;
}

/**
 * A random concentric maze. Several candidates are built and the most winding connected one is kept, so every
 * cell can be reached but the way to the middle is never a straight run. Falls back to a plain one with no walled links.
 * Magic doors (see Warp) are then added, as shortcuts the mice cannot use.
 */
export function generateMaze(rng, options = {}) {
  const { cols, rows, gaps, blockers, tunnels, doors, tries } = { ...DEFAULT_MAZE, ...options };
  let best = null;
  for (let i = 0; i < tries; i += 1) {
    const candidate = build(rng, cols, rows, gaps, blockers);
    if (!candidate.connected) continue;
    if (!best || candidate.pathLength > best.pathLength) best = candidate;
  }
  return addWarps(rng, best ?? build(rng, cols, rows, gaps, 0), tunnels, doors);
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
    /** Directions currently held, oldest first. */
    this.held = [];
    /** A direction tapped and let go before the customer could take the step; honoured for one step's time. */
    this.pending = null;
    this.pendingMs = 0;

    this.crumbs = new Uint8Array(maze.cols * maze.rows);
    this.crumbsTotal = 0;
    this.crumbsEaten = 0;
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        const atStart = x === maze.start.x && y === maze.start.y;
        if (!atStart && !maze.isChamber(x, y) && !maze.isDoor(x, y)) {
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
    const dist = maze.distances(maze.start.x, maze.start.y, { warps: true });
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

  /** Customer at the entrance, mice at their posts; nothing moves until a direction is held. */
  #placeEveryone() {
    this.player = { ...this.maze.start };
    this.dir = null;
    this.pending = null;
    this.sinceStep = Infinity;
    this.playerTimer = this.playerMs;
    this.started = this.held.length > 0;
    this.freeze = 0;
    this.mice.forEach((m, i) => Object.assign(m, this.spawns[i], { timer: randInt(this.rng, this.miceMs) }));
  }

  /**
   * A direction (a Dir value) is pressed. The customer walks that way for as long as it is held, and when several are
   * held the latest one wins wherever it is open, so holding right and tapping up turns at the first opening.
   */
  hold(dir) {
    if (this.result || !Number.isInteger(dir) || dir < 0 || dir > 3) return;
    this.held = this.held.filter((d) => d !== dir);
    this.held.push(dir);
    this.pending = dir;
    this.pendingMs = this.playerMs;
    this.started = true;
  }

  /** A direction is let go. A tap that was too quick to be walked still counts for one step. */
  release(dir) {
    this.held = this.held.filter((d) => d !== dir);
  }

  /** Lets go of everything (the game was paused, or the window lost focus). */
  releaseAll() {
    this.held = [];
    this.pending = null;
  }

  get over() {
    return this.result !== null;
  }

  /** Advances the simulation by `ms` and returns what happened: { type: 'crumb' | 'warp' | 'caught' | 'won' | 'lost', ... }. */
  update(ms) {
    const events = [];
    if (this.result || this.paused) return events;
    this.leftover = Math.min(this.leftover + ms, 250);
    while (this.leftover >= TICK && !this.result) {
      this.leftover -= TICK;
      if (this.pending !== null) {
        this.pendingMs -= TICK;
        if (this.pendingMs <= 0) this.pending = null;
      }
      if (this.freeze > 0) {
        this.freeze = Math.max(0, this.freeze - TICK);
        continue;
      }
      if (!this.started) continue;
      this.sinceStep += TICK;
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

  /** The way to go now: the most recently pressed direction that is open, or null (stand still). */
  #chooseDirection() {
    const { maze, player } = this;
    const order = [...this.held].reverse();
    if (this.pending !== null && !order.includes(this.pending)) order.push(this.pending);
    return order.find((dir) => maze.step(player.x, player.y, dir) !== null) ?? null;
  }

  #stepPlayer(events) {
    const { maze, player } = this;
    const dir = this.#chooseDirection();
    if (dir === null) return false;
    const move = maze.step(player.x, player.y, dir);
    this.dir = dir;
    this.sinceStep = 0;
    if (this.pending === dir) this.pending = null;
    player.x = move.x;
    player.y = move.y;
    if (move.warp) events.push({ type: 'warp', ...move.warp });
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

// The stockroom maze screen: a full-screen concentric labyrinth drawn in neon-blue lines, with crumbs to eat,
// mice on patrol and the customer, in the manner of an 8-bit arcade maze. Pure drawing; main.js owns the clock.
import { C, SCREEN_W } from '../render/palette.js';
import { Dir } from '../core/maze.js';
import { Screen, makeSprite } from '../render/screen.js';
import { wheel } from '../scenes/cheese-shop.js';
import { pad } from './hud.js';

/** Pixels per cell, and the box the maze is centred in (below the status row, above the hint row). */
export const MAZE_CELL = 14;
export const MAZE_AREA = Object.freeze({ x: 20, y: 18, w: 280, h: 168 });

const HEART = ['.aa.aa.', 'aaaaaaa', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...'];
const HEART_LOST = HEART.map((row) => row.replaceAll('a', 'b'));
const MICE = [C.LGREY, C.WHITE, C.MGREY];
const WHEELS = ['cheddar', 'emmental', 'blue', 'brie', 'sage'];
const HIT_FLASH_MS = 420;
const WARP_FX_MS = 380;
/** Each pair of magic doors has its own colour, so you can tell which door leads to which. */
const WARP_COLOURS = [C.PINK, C.LGREEN, C.CYAN, C.PURPLE, C.LGREY];

export const MAZE_HINT = 'HOLD ARROWS/WASD TO MOVE. P PAUSES.';
export const MAZE_HINT_START = 'HOLD ARROWS/WASD OR TOUCH TO MOVE.';

/** Canvas pixels a finger must be away from the customer's centre before it steers. */
export const TOUCH_DEAD_ZONE = 6;

/**
 * The directions a finger held at offset (dx, dy) from the customer asks for, as Dir values (N 0, E 1, S 2, W 3),
 * the one it points at most last. Holding them in this order means the customer slides along a wall towards the finger.
 */
export function touchDirections(dx, dy, dead = TOUCH_DEAD_ZONE) {
  const horizontal = Math.abs(dx) >= dead ? [dx > 0 ? 1 : 3] : [];
  const vertical = Math.abs(dy) >= dead ? [dy > 0 ? 2 : 0] : [];
  return Math.abs(dx) >= Math.abs(dy) ? [...vertical, ...horizontal] : [...horizontal, ...vertical];
}

export class MazeView {
  /** @param {import('../core/maze.js').Maze} maze */
  constructor(maze) {
    this.maze = maze;
    this.x = MAZE_AREA.x + Math.floor((MAZE_AREA.w - maze.cols * MAZE_CELL) / 2);
    this.y = MAZE_AREA.y + Math.floor((MAZE_AREA.h - maze.rows * MAZE_CELL) / 2);
    this.layer = null;
    this.hearts = null;
    this.hitAt = -Infinity;
    this.warpFx = null;
    this.chamber = this.#chamberBounds();
  }

  /** Pixel position of the centre of a cell on the screen. */
  centre(cx, cy) {
    return { x: this.x + cx * MAZE_CELL + Math.floor(MAZE_CELL / 2), y: this.y + cy * MAZE_CELL + Math.floor(MAZE_CELL / 2) };
  }

  /** The maze cell under a screen pixel, or null. */
  cellAt(px, py) {
    const cx = Math.floor((px - this.x) / MAZE_CELL);
    const cy = Math.floor((py - this.y) / MAZE_CELL);
    return this.maze.inside(cx, cy) ? { x: cx, y: cy } : null;
  }

  /** The player was caught: the screen border flashes red for a moment. */
  hit(time) {
    this.hitAt = time;
  }

  /** The customer went through a magic door: a burst of sparkles where he comes out. */
  warped(time, to, id) {
    this.warpFx = { time, to, id };
  }

  #chamberBounds() {
    const { maze } = this;
    let box = null;
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        if (!maze.isChamber(x, y)) continue;
        box = box ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
      }
    }
    return box;
  }

  /** Walls, the goal chamber and the entrance never change, so they are drawn once. */
  #build() {
    const { maze } = this;
    const w = maze.cols * MAZE_CELL + 3;
    const h = maze.rows * MAZE_CELL + 3;
    const s = new Screen(document.createElement('canvas'), w, h);

    const box = this.chamber;
    const cx0 = box.x0 * MAZE_CELL + 1;
    const cy0 = box.y0 * MAZE_CELL + 1;
    const cw = (box.x1 - box.x0 + 1) * MAZE_CELL;
    const ch = (box.y1 - box.y0 + 1) * MAZE_CELL;
    s.rect(cx0, cy0, cw, ch, C.BROWN);
    const rows = ch >= 26 ? [6, 17] : [Math.floor(ch / 2) - 2];
    const count = Math.max(1, Math.floor(cw / 26));
    const gap = cw / count;
    rows.forEach((cy, r) => {
      for (let i = 0; i < count; i += 1) {
        const shift = r % 2 ? gap / 2 : 0;
        const x = Math.round(cx0 + gap * (i + 0.5) - gap / 4 + shift);
        wheel(s, Math.min(cx0 + cw - 9, Math.max(cx0 + 9, x)), cy0 + cy, 8, 3, WHEELS[(i + r * 2) % WHEELS.length]);
      }
    });

    const horizontal = [];
    const vertical = [];
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        const gx = x * MAZE_CELL + 1;
        const gy = y * MAZE_CELL + 1;
        if (y === 0 && !maze.open(x, y, 0) && !maze.hasTunnel(x, y, 0)) horizontal.push([gx, gy]);
        if (x === 0 && !maze.open(x, y, 3) && !maze.hasTunnel(x, y, 3)) vertical.push([gx, gy]);
        if (!maze.open(x, y, 2) && !maze.hasTunnel(x, y, 2)) horizontal.push([gx, gy + MAZE_CELL]);
        if (!maze.open(x, y, 1) && !maze.hasTunnel(x, y, 1)) vertical.push([gx + MAZE_CELL, gy]);
      }
    }
    for (const [gx, gy] of horizontal) s.rect(gx - 1, gy - 1, MAZE_CELL + 3, 3, C.BLUE);
    for (const [gx, gy] of vertical) s.rect(gx - 1, gy - 1, 3, MAZE_CELL + 3, C.BLUE);
    for (const [gx, gy] of horizontal) s.rect(gx, gy, MAZE_CELL + 1, 1, C.LBLUE);
    for (const [gx, gy] of vertical) s.rect(gx, gy, 1, MAZE_CELL + 1, C.LBLUE);

    // the way in: a door set into the outer wall below the entrance cell
    const door = { x: maze.start.x * MAZE_CELL + 3, y: (maze.start.y + 1) * MAZE_CELL };
    s.rect(door.x, door.y, MAZE_CELL - 3, 3, C.ORANGE);
    s.rect(door.x + 1, door.y + 1, MAZE_CELL - 5, 1, C.YELLOW);
    return s.canvas;
  }

  /**
   * @param screen the main Screen
   * @param {{time: number, run: import('../core/maze.js').MazeRun, score: number, caption: string, paused: boolean, reduced?: boolean}} o
   */
  draw(screen, { time, run, score, caption, paused, reduced = false }) {
    const { maze } = this;
    this.layer ??= this.#build();
    this.hearts ??= { full: makeSprite(HEART), lost: makeSprite(HEART_LOST) };
    screen.clear(C.BLACK);
    this.#status(screen, run, score);
    screen.blit(this.layer, this.x - 1, this.y - 1);

    for (let cy = 0; cy < maze.rows; cy += 1) {
      for (let cx = 0; cx < maze.cols; cx += 1) {
        if (!run.crumbs[cy * maze.cols + cx]) continue;
        const p = this.centre(cx, cy);
        screen.rect(p.x - 1, p.y - 1, 2, 2, C.YELLOW);
      }
    }
    if (!reduced) this.#sparkle(screen, time);
    this.#magicDoors(screen, time, reduced);

    run.mice.forEach((m, i) => {
      const p = this.centre(m.x, m.y);
      mouse(screen, p.x, p.y, m.dir === 3 ? -1 : 1, Math.floor(time / 110) + i, MICE[i % MICE.length]);
    });
    const p = this.centre(run.player.x, run.player.y);
    const moving = run.started && run.freeze === 0 && !paused && run.sinceStep < run.playerMs * 2;
    const flashing = run.freeze > 0 && Math.floor(time / 90) % 2 === 0;
    const waiting = !run.started && run.freeze === 0 && Math.floor(time / 300) % 2 === 0;
    if (!waiting) customer(screen, p.x, p.y, moving ? (run.player.x + run.player.y) % 2 : 0, flashing ? C.RED : C.WHITE);
    this.#arrival(screen, time, reduced);

    if (time - this.hitAt < HIT_FLASH_MS && Math.floor((time - this.hitAt) / 70) % 2 === 0) {
      screen.frame(0, 0, SCREEN_W, 200, C.RED);
      screen.frame(1, 1, SCREEN_W - 2, 198, C.RED);
    }
    screen.textCentered(caption, SCREEN_W / 2, 190, C.LGREEN);
    if (paused) {
      screen.box(70, 72, 180, 54, C.BLACK, C.LBLUE);
      screen.textScaledCentered('PAUSED', SCREEN_W / 2, 79, C.YELLOW, 2, { shadow: C.DGREY });
      screen.textCentered('P OR TAP TO RESUME', SCREEN_W / 2, 102, C.WHITE);
      screen.textCentered('Q = GIVE UP', SCREEN_W / 2, 113, C.MGREY);
    }
  }

  #status(screen, run, score) {
    screen.text('LIVES', 8, 4, C.CYAN);
    if (run.maxLives <= 5) {
      for (let i = 0; i < run.maxLives; i += 1) screen.blit(i < run.lives ? this.hearts.full : this.hearts.lost, 52 + i * 9, 5);
    } else {
      screen.text(`${run.lives}/${run.maxLives}`, 52, 4, C.PINK);
    }
    screen.textCentered(`CRUMBS ${run.crumbsEaten}/${run.crumbsTotal}`, SCREEN_W / 2, 4, C.WHITE);
    screen.text(`SCORE ${pad(score)}`, 224, 4, C.LGREEN);
    screen.rect(8, 14, SCREEN_W - 16, 1, C.DGREY);
  }

  /** The tunnels in the outer wall and the doors at dead ends, shimmering in the colour of their pair. */
  #magicDoors(screen, time, reduced) {
    const phase = reduced ? 0 : Math.floor(time / 110);
    for (const w of this.maze.warps) {
      const colour = WARP_COLOURS[w.id % WARP_COLOURS.length];
      for (const end of [w.a, w.b]) {
        if (w.kind === 'tunnel') this.#tunnelEnd(screen, end, colour, phase);
        else this.#doorCell(screen, end, colour, phase);
      }
    }
  }

  /** A gap in the outer wall, filled with a shimmering bar of light. */
  #tunnelEnd(screen, { x, y, dir }, colour, phase) {
    const across = dir === Dir.N || dir === Dir.S;
    const x0 = this.x - 1 + (dir === Dir.E ? x + 1 : x) * MAZE_CELL + (across ? 3 : 0);
    const y0 = this.y - 1 + (dir === Dir.S ? y + 1 : y) * MAZE_CELL + (across ? 0 : 3);
    screen.rect(x0, y0, across ? MAZE_CELL - 3 : 3, across ? 3 : MAZE_CELL - 3, colour);
    for (let i = 0; i < MAZE_CELL - 3; i += 1) {
      if ((i + phase) % 4 === 0) screen.rect(across ? x0 + i : x0 + 1, across ? y0 + 1 : y0 + i, 1, 1, C.WHITE);
    }
  }

  /** A dead end that is really a doorway: a framed opening with light sliding up it. */
  #doorCell(screen, { x, y }, colour, phase) {
    const p = this.centre(x, y);
    screen.rect(p.x - 4, p.y - 5, 9, 10, colour);
    screen.rect(p.x - 3, p.y - 4, 7, 8, C.BLACK);
    for (let k = 0; k < 3; k += 1) screen.rect(p.x - 3, p.y - 4 + ((k * 3 + phase) % 8), 7, 1, k === 0 ? C.WHITE : colour);
  }

  /** Sparkles flying out from where the customer came through a magic door. */
  #arrival(screen, time, reduced) {
    const fx = this.warpFx;
    if (!fx) return;
    const age = time - fx.time;
    if (reduced || age >= WARP_FX_MS) {
      this.warpFx = null;
      return;
    }
    if (age < 0) return;
    const p = this.centre(fx.to.x, fx.to.y);
    const r = 3 + Math.floor((age / WARP_FX_MS) * 9);
    const d = Math.round(r * 0.7);
    const colour = WARP_COLOURS[fx.id % WARP_COLOURS.length];
    [[r, 0], [-r, 0], [0, r], [0, -r], [d, d], [-d, d], [d, -d], [-d, -d]].forEach(([dx, dy], i) => {
      screen.rect(p.x + dx, p.y + dy, 2, 2, i % 2 ? C.WHITE : colour);
    });
  }

  /** A few twinkles over the cheese in the middle, so the goal catches the eye. */
  #sparkle(screen, time) {
    const { x0, y0, x1, y1 } = this.chamber;
    const w = (x1 - x0 + 1) * MAZE_CELL;
    const h = (y1 - y0 + 1) * MAZE_CELL;
    const step = Math.floor(time / 180);
    for (let k = 0; k < 4; k += 1) {
      const px = this.x + x0 * MAZE_CELL + 1 + ((k * 53 + step * 37) % Math.max(1, w - 4)) + 2;
      const py = this.y + y0 * MAZE_CELL + 1 + ((k * 29 + step * 11) % Math.max(1, h - 4)) + 2;
      screen.rect(px - 1, py, 3, 1, C.YELLOW);
      screen.rect(px, py - 1, 1, 3, C.YELLOW);
      screen.rect(px, py, 1, 1, C.WHITE);
    }
  }
}

/** A flip-aware pixel rectangle relative to a centre point: `facing` -1 mirrors the sprite left to right. */
function mirrored(screen, cx, cy, facing) {
  return (dx, dy, w, h, colour) => screen.rect(facing > 0 ? cx + dx : cx - dx - w + 1, cy + dy, w, h, colour);
}

function mouse(screen, cx, cy, facing, step, body) {
  const px = mirrored(screen, cx, cy, facing);
  const f = step % 2;
  px(-5, 1 - f, 3, 1, C.PINK);
  px(-3, -1, 6, 4, body);
  px(3, 0, 2, 3, body);
  px(5, 1, 1, 1, C.PINK);
  px(1, -2, 2, 2, C.PINK);
  px(4, 0, 1, 1, C.BLACK);
  px(-2 + f, 3, 1, 1, C.MGREY);
  px(1 - f, 3, 1, 1, C.MGREY);
}

/** The customer: the 1980s stick figure from the walk, in his scarf, in miniature. */
function customer(screen, cx, cy, stride, colour) {
  screen.rect(cx - 1, cy - 5, 3, 3, colour);
  screen.rect(cx - 2, cy - 2, 5, 1, C.CYAN);
  screen.rect(cx, cy - 1, 1, 4, colour);
  screen.rect(cx - 2, cy - 1 + stride, 1, 2, colour);
  screen.rect(cx + 2, cy - 1 + (1 - stride), 1, 2, colour);
  screen.rect(cx - 1 - stride, cy + 3, 1, 2, colour);
  screen.rect(cx + 1 + stride, cy + 3, 1, 2, colour);
}

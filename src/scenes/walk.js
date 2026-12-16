// The walk to the other counter: a 1980s stick figure crosses the corridor, a door swings open, and a
// C64-style tape loader "loads" the next shop. Pure drawing plus a timeline; main.js owns the clock.
import { C } from '../render/palette.js';
import { ellipsise, wrapText } from '../render/screen.js';
import { SCENE_W as W, SCENE_H as H, offscreen } from './cheese-shop.js';
import { bricks } from './bonus-scenes.js';

/** Timeline in milliseconds: walking, door opens, stepping through, loading, done. */
export const T = Object.freeze({ open: 2800, enter: 3400, load: 4200, end: 5700 });

/** A loading-screen tip types out once "READY." is up, then stays long enough to be read. All times are ms into the loader. */
export const TIP = Object.freeze({ from: 1250, charMs: 14, holdMs: 2200, x: 32, y: 100, cols: 32, maxRows: 6 });

/** When the walk ends: at T.end, or later when a tip needs time to type out and be read. */
export function walkEnd(tip) {
  if (!tip) return T.end;
  return Math.max(T.end, T.load + TIP.from + tip.length * TIP.charMs + TIP.holdMs);
}

const STEP_MS = 210;
const DOOR = { x: 150, w: 28, top: 22, bottom: 64 };
const FLOOR_Y = 80;

const LOOKS = {
  crypt: { wall: { fill: C.DGREY, mortar: C.BLACK, light: C.MGREY }, leaf: C.BLACK, trim: C.PURPLE, glow: C.PURPLE, sign: { fill: C.BLACK, border: C.PURPLE, ink: C.LGREEN } },
  dungeon: { wall: { fill: C.ORANGE, mortar: C.BROWN, alt: C.DGREY }, leaf: C.BROWN, trim: C.MGREY, glow: C.ORANGE, sign: { fill: C.BROWN, border: C.ORANGE, ink: C.WHITE } },
  tower: { wall: { fill: C.BLUE, mortar: C.BLACK, alt: C.PURPLE }, leaf: C.BLUE, trim: C.YELLOW, glow: C.CYAN, sign: { fill: C.BLACK, border: C.CYAN, ink: C.YELLOW } },
  wine: { wall: { fill: C.PURPLE, mortar: C.BLACK, alt: C.DGREY }, leaf: C.BROWN, trim: C.RED, glow: C.PINK, sign: { fill: C.BLACK, border: C.RED, ink: C.PINK } },
  bread: { wall: { fill: C.ORANGE, mortar: C.BROWN, alt: C.YELLOW }, leaf: C.BROWN, trim: C.YELLOW, glow: C.YELLOW, sign: { fill: C.BROWN, border: C.YELLOW, ink: C.WHITE } },
  stockroom: { wall: { fill: C.DGREY, mortar: C.BLACK, alt: C.BROWN }, leaf: C.BROWN, trim: C.ORANGE, glow: C.YELLOW, sign: { fill: C.BLACK, border: C.ORANGE, ink: C.YELLOW }, counter: 'STAFF ONLY >' },
};

const lerp = (a, b, p) => a + (b - a) * p;
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const ease = (p) => p * p * (3 - 2 * p);

/** Sound cues whose moment falls in (prev, now]. Footsteps tick while he walks. */
export function walkCues(prev, now) {
  const cues = [];
  const stepsBefore = Math.floor(Math.max(0, Math.min(prev, T.open)) / STEP_MS);
  const stepsNow = Math.floor(Math.max(0, Math.min(now, T.open)) / STEP_MS);
  for (let i = stepsBefore; i < stepsNow; i++) cues.push('step');
  if (prev < T.open && now >= T.open) cues.push('door');
  if (prev < T.load && now >= T.load) cues.push('loading');
  return cues;
}

/** Enter / tap: jump to the loader if the walk is still going, otherwise finish. */
export function skipTarget(t) {
  return t < T.load ? { action: 'jump', to: T.load } : { action: 'finish' };
}

function stickFigure(s, x, ground, phase, k, moving) {
  const swing = moving ? Math.sin(phase) : 0.3;
  const lift = moving ? Math.cos(phase) : 0;
  const hipY = ground - 10 * k;
  const neckY = hipY - 9 * k;
  const headY = neckY - 3.5 * k;
  const shoulder = neckY + 2 * k;
  const pass = (dx, dy, colour) => {
    const X = x + dx;
    const Y = dy;
    s.ellipse(X, headY + Y, Math.max(1, Math.round(3 * k)), Math.max(1, Math.round(3 * k)), colour);
    s.line(X, neckY + Y, X, hipY + Y, colour);
    s.line(X, hipY + Y, X + swing * 6 * k, ground - Math.max(0, lift) * 2 * k + Y, colour);
    s.line(X, hipY + Y, X - swing * 6 * k, ground - Math.max(0, -lift) * 2 * k + Y, colour);
    s.line(X, shoulder + Y, X - swing * 5 * k, shoulder + 6 * k + Y, colour);
    s.line(X, shoulder + Y, X + swing * 5 * k, shoulder + 6 * k + Y, colour);
  };
  pass(1, 1, C.BLACK);
  pass(0, 0, C.WHITE);
  // a scarf, because the 80s were cold
  s.rect(x - Math.round(2 * k), neckY, Math.max(2, Math.round(5 * k)), Math.max(1, Math.round(k)), C.CYAN);
  s.line(x - 2 * k, neckY, x - 5 * k, neckY + 3 * k + (moving ? Math.round(lift) : 0), C.CYAN);
  s.rect(x + Math.round(k), Math.round(headY - 4 * k), Math.max(1, Math.round(2 * k)), Math.max(1, Math.round(k)), C.YELLOW);
}

function doorLeaf(s, look, w) {
  const { x, top, bottom } = DOOR;
  const h = bottom - top;
  s.rect(x, top, w, h, look.leaf);
  s.frame(x, top, w, h, look.trim);
  if (w < 12) return;
  for (let px = x + 7; px < x + w - 2; px += 7) s.rect(px, top + 1, 1, h - 2, look.trim === C.YELLOW ? C.BLACK : C.DGREY);
  s.rect(x + w - 6, top + 22, 3, 3, look.trim === C.YELLOW ? C.YELLOW : C.LGREY);
  if (w >= 24) {
    s.rect(x + 8, top + 8, 3, 3, look.trim);
    s.rect(x + 15, top + 14, 3, 3, look.trim);
  }
}

function buildBackdrop(s, theme, look) {
  s.rect(0, 0, W, 64, C.PINK);
  for (let x = 0; x < 116; x += 12) {
    s.rect(x, 0, 4, 64, C.RED);
    s.rect(x + 4, 0, 1, 64, C.BROWN);
  }
  s.clipped(120, 0, W - 120, 64, () => bricks(s, look.wall));
  s.rect(116, 0, 4, 64, C.BROWN);
  s.rect(116, 0, 1, 64, C.ORANGE);

  s.rect(10, 22, 104, 12, C.BLACK);
  s.frame(10, 22, 104, 12, C.YELLOW);
  s.text(look.counter ?? 'COUNTER 2 >>', 14, 24, C.YELLOW);
  s.rect(24, 40, 16, 12, C.BROWN);
  s.rect(26, 42, 12, 8, C.WHITE);
  s.rect(29, 44, 6, 4, C.YELLOW);
  s.rect(70, 40, 16, 12, C.BROWN);
  s.rect(72, 42, 12, 8, C.WHITE);
  s.rect(75, 44, 6, 4, C.RED);

  s.rect(0, 62, W, 2, C.ORANGE);
  s.rect(0, 64, W, 36, C.BROWN);
  for (let y = 70; y < H; y += 7) s.rect(0, y, W, 1, C.ORANGE);

  const door = ellipsise((theme.door ?? theme.place ?? '').toUpperCase(), 14);
  const sw = door.length * 8 + 8;
  const sx = Math.max(4, Math.min(W - sw - 2, DOOR.x + Math.round((DOOR.w - sw) / 2)));
  s.rect(sx, 8, sw, 11, look.sign.fill);
  s.frame(sx, 8, sw, 11, look.sign.border);
  s.text(door, sx + 4, 10, look.sign.ink);
  s.rect(DOOR.x - 3, DOOR.top - 3, DOOR.w + 6, DOOR.bottom - DOOR.top + 3, C.BROWN);
}

/** @param {{id: string, door?: string, place?: string}} theme */
export function createWalk(theme) {
  const look = LOOKS[theme.id] ?? LOOKS.dungeon;
  let bg = null;
  const dyn = offscreen();

  return {
    width: W,
    height: H,
    draw(screen, x, y, t) {
      if (!bg) {
        const s = offscreen();
        buildBackdrop(s, theme, look);
        bg = s.canvas;
      }
      dyn.ctx.clearRect(0, 0, W, H);
      const open = clamp01((t - T.open) / (T.enter - T.open));
      const opened = t >= T.open;
      if (opened) {
        const flick = theme.id === 'dungeon' && Math.floor(t / 110) % 2 ? C.RED : look.glow;
        dyn.rect(DOOR.x, DOOR.top, DOOR.w, DOOR.bottom - DOOR.top, C.BLACK);
        dyn.rect(DOOR.x + 3, DOOR.top + 3, DOOR.w - 6, DOOR.bottom - DOOR.top - 3, flick);
      }

      const walking = t < T.open;
      if (t < T.load) {
        let fx = lerp(-8, 146, clamp01(t / T.open));
        let fy = FLOOR_Y;
        let k = 1;
        if (t >= T.enter) {
          const p = ease(clamp01((t - T.enter) / (T.load - T.enter)));
          fx = lerp(146, DOOR.x + DOOR.w / 2, p);
          fy = lerp(FLOOR_Y, DOOR.bottom, p);
          k = lerp(1, 0.4, p);
        }
        const stepping = walking || t >= T.enter;
        stickFigure(dyn, fx, fy, (t / STEP_MS) * Math.PI, k, stepping);
      }
      doorLeaf(dyn, look, opened ? Math.round(lerp(DOOR.w, 4, ease(open))) : DOOR.w);

      screen.blit(bg, x, y);
      screen.blit(dyn.canvas, x, y);
    },
  };
}

const STRIPES = [C.RED, C.CYAN, C.BLUE, C.YELLOW, C.PURPLE, C.GREEN];

/** The full-screen tape loader. `s` is the time in ms since loading began; `tip` is an optional hint shown under READY. */
export function drawLoading(screen, s, place, { reduced = false, tip = null } = {}) {
  const label = ellipsise(String(place ?? '').toUpperCase(), 22);
  screen.clear(C.LBLUE);
  const loading = s >= 600 && s < 1250 && !reduced;
  if (loading) {
    const frame = Math.floor(s / 45);
    let y = 0;
    let n = 0;
    while (y < 200) {
      const h = 2 + (((frame * 31 + n * 17) * 2654435761) >>> 26) % 7;
      screen.rect(0, y, 320, h, STRIPES[(n + frame) % STRIPES.length]);
      y += h;
      n += 1;
    }
  }
  screen.rect(24, 20, 272, 160, C.BLUE);
  const left = 32;
  const lines = [`LOAD "${label}"`];
  if (s >= 200) lines.push('', `SEARCHING FOR ${label}`);
  if (s >= 600) lines.push('LOADING');
  if (s >= 1250) lines.push('', 'READY.');
  lines.forEach((line, i) => screen.text(line, left, 28 + i * 9, C.LBLUE));
  if (Math.floor(s / 350) % 2 === 0) screen.rect(left, 28 + (s < 200 ? 4 : lines.length) * 9, 8, 8, C.LBLUE);
  if (s < 200) screen.text('PRESS PLAY ON TAPE', left, 28 + 18, C.LBLUE);
  if (tip && s >= TIP.from) drawTip(screen, tip, s - TIP.from, reduced);
}

/** The tip, word-wrapped and typed out row by row (all at once for reduced motion). */
function drawTip(screen, tip, since, reduced) {
  const rows = wrapText(tip.toUpperCase(), TIP.cols).slice(0, TIP.maxRows);
  let left = reduced ? Infinity : Math.floor(since / TIP.charMs);
  screen.text('TIP:', TIP.x, TIP.y, C.YELLOW);
  rows.forEach((row, i) => {
    if (left <= 0) return;
    screen.text(row.slice(0, left), TIP.x, TIP.y + 11 + i * 9, C.WHITE);
    left -= row.length + 1;
  });
}

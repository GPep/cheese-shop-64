// Pixel-art interior of Mr Rindley's stockroom: crates, cheese wheels, a bulb that cannot be trusted, a pair of
// eyes in the dark and a mouse with places to be. Nobody is behind the counter; the player is on his own.
import { C } from '../render/palette.js';
import { SCENE_W as W, SCENE_H as H, offscreen, shelf, wheel, wedge } from './cheese-shop.js';
import { bricks, plaque } from './bonus-scenes.js';

const FLOOR_Y = 64;
const BULB = { x: 100, y: 24 };
const ALCOVE = { x: 82, y: 30, w: 36, h: 32 };
const MOUSE_CYCLE = 9000;
const MOUSE_RUN = 0.32;

function crate(s, x, y, w, h) {
  s.rect(x, y, w, h, C.BROWN);
  s.frame(x, y, w, h, C.BLACK);
  s.rect(x + 1, y + 1, w - 2, 1, C.ORANGE);
  s.line(x + 2, y + 2, x + w - 3, y + h - 3, C.ORANGE);
  s.line(x + w - 3, y + 2, x + 2, y + h - 3, C.ORANGE);
}

function barrel(s, cx, y, w, h) {
  s.rect(cx - w / 2, y, w, h, C.BROWN);
  s.ellipse(cx, y, w / 2, 3, C.ORANGE);
  s.ellipse(cx, y + h, w / 2, 3, C.BROWN);
  for (const dy of [h * 0.3, h * 0.7]) s.rect(cx - w / 2, y + dy, w, 2, C.DGREY);
  s.rect(cx - w / 2 + 2, y + 2, 1, h - 3, C.YELLOW);
}

function build(theme) {
  const bg = offscreen();
  bricks(bg, { fill: C.DGREY, mortar: C.BLACK, alt: C.BROWN }, FLOOR_Y);
  plaque(bg, theme.place, { fill: C.BLACK, border: C.ORANGE, ink: C.YELLOW });

  // the shelving: crates, and wheels that have seen better weeks
  for (const y of [28, 44, 60]) shelf(bg, 6, y, 62);
  crate(bg, 8, 15, 14, 13);
  wheel(bg, 38, 22, 9, 5, 'cheddar');
  crate(bg, 52, 17, 13, 11);
  wheel(bg, 16, 38, 8, 4, 'blue');
  crate(bg, 30, 31, 15, 13);
  wheel(bg, 56, 37, 9, 5, 'emmental');
  crate(bg, 10, 49, 16, 11);
  wheel(bg, 40, 54, 9, 4, 'sage');
  wheel(bg, 58, 54, 7, 4, 'brie');

  // the dark alcove the eyes live in
  bg.rect(ALCOVE.x, ALCOVE.y, ALCOVE.w, ALCOVE.h, C.BLACK);
  bg.frame(ALCOVE.x - 1, ALCOVE.y - 1, ALCOVE.w + 2, ALCOVE.h + 2, C.MGREY);

  // the heavy door at the back, with a cheese on it
  bg.rect(134, 16, 40, 46, C.BROWN);
  bg.frame(134, 16, 40, 46, C.BLACK);
  for (const y of [24, 48]) bg.rect(134, y, 40, 3, C.DGREY);
  for (let x = 144; x < 174; x += 10) bg.rect(x, 17, 1, 44, C.BLACK);
  wedge(bg, 147, 32);
  bg.rect(168, 38, 3, 4, C.YELLOW);
  bg.rect(176, 14, 2, 50, C.DGREY);

  // a cobweb in the corner
  for (const [x, y] of [[199, 22], [186, 26], [174, 5], [190, 14]]) bg.line(199, 0, x, y, C.MGREY);
  bg.line(190, 0, 199, 9, C.MGREY);
  bg.line(180, 0, 199, 18, C.MGREY);

  // the floor
  bg.rect(0, FLOOR_Y, W, H - FLOOR_Y, C.DGREY);
  bg.rect(0, FLOOR_Y, W, 2, C.MGREY);
  for (let y = FLOOR_Y + 8; y < H; y += 9) bg.rect(0, y, W, 1, C.BLACK);
  for (let row = 0, y = FLOOR_Y + 2; y < H; row++, y += 9) {
    for (let x = (row % 2) * 17; x < W; x += 34) bg.rect(x, y, 1, 9, C.BLACK);
  }

  const fg = offscreen();
  crate(fg, 0, 72, 26, 24);
  crate(fg, 6, 56, 18, 16);
  barrel(fg, 176, 70, 22, 22);
  barrel(fg, 156, 78, 18, 18);
  crate(fg, 118, 88, 22, 12);
  fg.rect(0, 98, W, 2, C.BLACK);

  return { bg: bg.canvas, fg: fg.canvas };
}

function mouse(s, x, y, step) {
  const f = step % 2;
  s.rect(x - 6, y - 1, 5, 1, C.PINK);
  s.rect(x - 9, y - 2 + f, 4, 1, C.PINK);
  s.ellipse(x, y - 2, 4, 3, C.LGREY);
  s.rect(x + 3, y - 3, 3, 3, C.LGREY);
  s.rect(x + 6, y - 2, 1, 1, C.PINK);
  s.rect(x + 3, y - 6, 2, 2, C.PINK);
  s.rect(x + 4, y - 3, 1, 1, C.BLACK);
  s.rect(x - 2 + f, y + 1, 2, 1, C.MGREY);
  s.rect(x + 1 - f, y + 1, 2, 1, C.MGREY);
}

/** The bulb is on, except for a stutter or two every few seconds. */
export function bulbOn(t) {
  const p = t % 4300;
  return !((p > 3900 && p < 4000) || (p > 4120 && p < 4170));
}

/** @param {{id: string, place?: string, name?: string}} theme the theme object from the mazeStart event */
export function createStockroomScene(theme) {
  const label = String(theme.place ?? theme.name ?? 'THE STOCKROOM').toUpperCase();
  let layers = null;
  const front = offscreen();

  return {
    width: W,
    height: H,
    draw(screen, x, y, state) {
      layers ??= build({ ...theme, place: label });
      const t = state.t;
      front.ctx.clearRect(0, 0, W, H);

      const eyes = t % 6000;
      if (eyes > 1400 && !(eyes > 3000 && eyes < 3160)) {
        for (const ex of [93, 105]) {
          front.rect(ex, 44, 3, 2, C.YELLOW);
          front.rect(ex + 1, 44, 1, 2, C.RED);
        }
      }

      const p = (t % MOUSE_CYCLE) / MOUSE_CYCLE;
      if (p < MOUSE_RUN) mouse(front, -10 + (p / MOUSE_RUN) * 222, 84, Math.floor(t / 90));

      front.rect(BULB.x, 11, 1, BULB.y - 15, C.BLACK);
      front.rect(BULB.x - 2, BULB.y - 5, 5, 3, C.MGREY);
      if (bulbOn(t)) {
        front.ellipse(BULB.x, BULB.y, 4, 4, C.YELLOW);
        front.rect(BULB.x - 1, BULB.y - 2, 2, 2, C.WHITE);
        for (let dy = -9; dy <= 9; dy++) {
          for (let dx = -12; dx <= 12; dx++) {
            if ((dx + dy) % 3 === 0 && (dx * dx) / 144 + (dy * dy) / 81 > 0.36 && (dx * dx) / 144 + (dy * dy) / 81 < 1) front.rect(BULB.x + dx, BULB.y + dy, 1, 1, C.ORANGE);
          }
        }
      } else {
        front.ellipse(BULB.x, BULB.y, 4, 4, C.DGREY);
      }

      screen.blit(layers.bg, x, y);
      screen.blit(front.canvas, x, y);
      screen.blit(layers.fg, x, y);
    },
  };
}

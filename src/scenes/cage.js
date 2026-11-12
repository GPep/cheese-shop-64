// The caged hipster(s) of the "vegan cheese" joke: a 312x100 cellar vignette drawn with palette rectangles, the cage on
// the left and Mr Rindley's "Fresh in" notice board on the right.
// Static layers (wall, back bars, front bars, straw, the board) are rendered once; the men are redrawn each frame so
// they can sway, blink, cry and talk. Everything touching the DOM is lazy, so Node can import this file.
import { C } from '../render/palette.js';
import { Screen } from '../render/screen.js';

export const VIGNETTE_W = 312;
export const VIGNETTE_H = 100;

const FLOOR = 84; // where the men's boots end
const MAN_H = 72;
const CAGE = { left: 3, right: 143, top: 4, bottom: 88 };
const BOARD = { x: 162, y: 2, w: 148, h: 86 };
const SLIDE_MS = 700;
const SLIDE_PX = 70;

/** The original man, after the photo: blond-brown waves, ginger beard, brown beanie, red/navy plaid, black straps. */
const ORIGINAL = {
  beanie: C.BROWN,
  rib: C.ORANGE,
  hair: C.ORANGE,
  hairLight: C.YELLOW,
  hairShade: C.BROWN,
  beard: C.BROWN,
  streak: C.ORANGE,
  beardLen: 46,
  stache: C.ORANGE,
  shirt: { base: C.RED, stripe: C.BLUE, line: C.LGREY },
  tote: false,
};

/** The player's hipster: the same species, a different specimen (man bun instead of a beanie, shaved sides). */
export const PLAYER = {
  bun: true,
  hair: C.BROWN,
  hairLight: C.ORANGE,
  hairShade: C.BLACK,
  beard: C.DGREY,
  streak: C.MGREY,
  beardLen: 38,
  stache: C.DGREY,
  shirt: { base: C.GREEN, stripe: C.BLACK, line: C.LGREEN },
  tote: true,
};

export function canvasScreen(w, h) {
  return new Screen(document.createElement('canvas'), w, h);
}

export const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * One unhappy hipster, `top` being the top of his beanie (or bun) and `cx` his centre line.
 * `state`: t (ms), talking, phase (desynchronises two men).
 */
export function drawHipster(s, cx, top, look, { t, talking = false, phase = 0 }) {
  const sway = Math.round(Math.sin(t / 1100 + phase));
  const hy = talking && Math.floor(t / 130) % 2 === 1 ? 1 : 0;
  const R = (x, y, w, h, c) => s.rect(cx + sway + x, top + y, w, h, c);
  const H = (x, y, w, h, c) => R(x, y + hy, w, h, c);
  const { shirt } = look;

  // Legs and boots
  R(-10, 64, 9, 8, C.DGREY);
  R(1, 64, 9, 8, C.DGREY);
  R(-11, 70, 10, 2, C.BROWN);
  R(0, 70, 10, 2, C.BROWN);

  // Plaid shirt: a base, wide stripes both ways and thin pale lines between
  R(-14, 44, 28, 20, shirt.base);
  for (let x = 0; x < 28; x += 8) R(-14 + x + 2, 44, 2, 20, shirt.stripe);
  for (let y = 0; y < 20; y += 8) R(-14, 44 + y + 2, 28, 2, shirt.stripe);
  for (let x = 0; x < 28; x += 8) R(-14 + x + 6, 44, 1, 20, shirt.line);
  for (let y = 0; y < 20; y += 8) R(-14, 44 + y + 6, 28, 1, shirt.line);
  // Arms hanging, hands clasped low
  for (const ax of [-19, 14]) {
    R(ax, 45, 5, 19, shirt.base);
    R(ax, 49, 5, 2, shirt.stripe);
    R(ax, 57, 5, 2, shirt.stripe);
    R(ax, 62, 5, 2, shirt.line);
    R(ax, 64, 5, 3, C.PINK);
  }
  R(-6, 44, 4, 4, shirt.stripe);
  R(2, 44, 4, 4, shirt.stripe);

  if (look.tote) {
    R(14, 56, 14, 16, C.LGREY);
    R(14, 56, 14, 1, C.WHITE);
    R(16, 59, 5, 4, C.GREEN);
    R(20, 58, 3, 2, C.GREEN);
    R(17, 63, 8, 1, C.BLACK);
    s.line(cx + sway + 12, top + 45, cx + sway + 21, top + 56, C.BROWN, 2);
  } else {
    // Backpack straps with a chest buckle
    for (const sx of [-11, 7]) {
      R(sx, 44, 4, 20, C.BLACK);
      R(sx, 44, 1, 20, C.DGREY);
    }
    R(-7, 53, 14, 2, C.BLACK);
    R(-1, 52, 3, 4, C.LGREY);
  }

  // Hair tucked under the beanie, level with the ears (no locks hanging out at the sides)
  for (let row = look.bun ? 21 : 11; row < 21; row++) {
    H(-11, row, 2, 1, look.hair);
    H(10, row, 2, 1, look.hair);
    if (row % 3 === 1) {
      H(-11, row, 1, 1, look.hairLight);
      H(11, row, 1, 1, look.hairLight);
    }
  }

  // Neck and face
  H(-4, 40, 8, 6, C.PINK);
  H(-9, 11, 19, 22, C.PINK);

  // Beard: sideburns, then full width, tapering to the chin
  const taperFrom = Math.max(30, look.beardLen - 14);
  for (let y = 22; y < look.beardLen; y++) {
    const half = y > taperFrom ? 9 - Math.round(((y - taperFrom) * 6) / (look.beardLen - taperFrom)) : 9;
    if (y < 26) {
      H(-9, y, 4, 1, look.beard);
      H(6, y, 4, 1, look.beard);
    } else {
      H(-half, y, half * 2 + 1, 1, look.beard);
    }
  }
  for (let i = 0; i < 16; i++) {
    const x = -8 + ((i * 7) % 17);
    const y = 26 + ((i * 5) % 14);
    if (y < look.beardLen - 1) H(x, y, 1, 2, look.streak);
  }
  // Moustache with drooping ends, then a frown
  H(-7, 25, 14, 3, look.stache);
  H(-8, 28, 2, 2, look.stache);
  H(6, 28, 2, 2, look.stache);
  H(-1, 25, 2, 1, look.beard);
  if (talking && Math.floor(t / 110) % 3 !== 0) {
    H(-3, 29, 7, 3, C.BLACK);
    H(-2, 31, 5, 1, C.RED);
  } else {
    H(-3, 29, 6, 1, C.RED);
    H(-3, 30, 6, 1, C.BLACK);
    H(-4, 31, 1, 1, C.BLACK);
    H(3, 31, 1, 1, C.BLACK);
  }
  // Nose
  H(-1, 20, 3, 5, C.PINK);
  H(1, 22, 1, 3, C.ORANGE);

  // Thick black-rimmed glasses, pupils low in the lenses
  const blink = Math.floor(t / 90 + phase * 40) % 40 === 0;
  H(-10, 14, 10, 8, C.BLACK);
  H(1, 14, 10, 8, C.BLACK);
  H(-1, 16, 3, 2, C.BLACK);
  H(-8, 16, 6, 4, blink ? C.PINK : C.WHITE);
  H(3, 16, 6, 4, blink ? C.PINK : C.WHITE);
  if (blink) {
    H(-8, 19, 6, 1, C.BLACK);
    H(3, 19, 6, 1, C.BLACK);
  } else {
    H(-6, 18, 2, 2, C.BLACK);
    H(5, 18, 2, 2, C.BLACK);
  }
  // Brows slanted up towards the middle
  H(-10, 13, 3, 1, look.hairShade === C.BLACK ? C.BLACK : C.BROWN);
  H(-7, 12, 5, 1, look.hairShade === C.BLACK ? C.BLACK : C.BROWN);
  H(3, 12, 5, 1, look.hairShade === C.BLACK ? C.BLACK : C.BROWN);
  H(8, 13, 3, 1, look.hairShade === C.BLACK ? C.BLACK : C.BROWN);

  // A tear rolling down each cheek, one after the other
  const drop = Math.floor(t / 110 + phase * 10) % 18;
  if (drop < 15) H(-6, 22 + drop, 1, 2, C.LBLUE);
  const drop2 = Math.floor(t / 110 + phase * 10 + 9) % 18;
  if (drop2 < 15) H(6, 22 + drop2, 1, 2, C.LBLUE);

  if (look.bun) {
    // Man bun: combed-back crown, shaved sides, a round knot on top held by a hair tie
    const crown = [6, 8, 9, 10, 10];
    crown.forEach((hw, i) => {
      const y = 6 + i;
      H(-hw, y, hw * 2, 1, look.hair);
      for (const x of [-5, -2, 1, 4]) if (Math.abs(x) < hw - 1 && i < 4) H(x, y, 1, 1, look.hairLight);
      if (i >= 3) {
        H(-hw, y, 2, 1, look.beard);
        H(hw - 2, y, 2, 1, look.beard);
      }
    });
    const knot = [3, 5, 6, 6, 5];
    knot.forEach((hw, y) => H(-hw, y, hw * 2, 1, look.hair));
    for (const [x, y, w] of [[-2, 0, 2], [-4, 1, 2], [-5, 2, 1], [-4, 3, 1]]) H(x, y, w, 1, look.hairLight);
    for (const [x, y, w] of [[-2, 2, 4], [3, 2, 1], [3, 3, 2], [1, 4, 3]]) H(x, y, w, 1, look.hairShade);
    H(-4, 5, 8, 1, C.ORANGE);
  } else {
    // Knitted beanie with a ribbed fold
    const dome = [6, 8, 9, 10, 11, 12, 12, 12];
    dome.forEach((hw, y) => H(-hw, y, hw * 2, 1, look.beanie));
    for (let y = 1; y < 8; y++) {
      for (let x = -11; x < 11; x++) if ((x + y) % 4 === 0 && Math.abs(x) < dome[y]) H(x, y, 1, 1, look.rib);
    }
    H(-13, 8, 26, 3, look.beanie);
    for (let x = -12; x < 13; x += 2) H(x, 8, 1, 3, look.rib);
    H(-13, 10, 26, 1, C.BLACK);
  }
}

export function drawTorch(s, x, y, t) {
  const f = Math.floor(t / 90 + x) % 3;
  s.rect(x - 1, y, 3, 12, C.BROWN);
  s.rect(x - 4, y - 2, 9, 3, C.MGREY);
  s.ellipse(x, y - 7, 3, 4 + (f === 0 ? 1 : 0), C.ORANGE);
  s.ellipse(x, y - 6, 1, 2 + (f === 1 ? 1 : 0), C.YELLOW);
  if (f === 2) s.rect(x + 1, y - 13, 1, 2, C.RED);
}

export function drawWall(s) {
  s.rect(0, 0, VIGNETTE_W, VIGNETTE_H, C.BLACK);
  const bw = 20;
  const bh = 8;
  for (let row = 0; row * bh < 90; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let x = -off, col = 0; x < VIGNETTE_W; x += bw, col++) {
      const lit = (row * 7 + col * 3) % 5 === 0;
      s.rect(x + 1, row * bh + 1, bw - 1, bh - 1, lit ? C.MGREY : C.DGREY);
      s.rect(x + 1, row * bh + 1, bw - 1, 1, lit ? C.LGREY : C.MGREY);
    }
  }
  // Flagstone floor
  s.rect(0, 90, VIGNETTE_W, 10, C.DGREY);
  for (let x = 0; x < VIGNETTE_W; x += 26) s.rect(x, 90, 1, 10, C.BLACK);
  s.rect(0, 90, VIGNETTE_W, 1, C.BLACK);
}

function drawStraw(s) {
  s.rect(CAGE.left + 2, FLOOR - 2, CAGE.right - CAGE.left - 4, CAGE.bottom - FLOOR + 2, C.BROWN);
  for (let i = 0; i < 70; i++) {
    const x = CAGE.left + 4 + ((i * 37) % (CAGE.right - CAGE.left - 16));
    const y = FLOOR - 2 + ((i * 13) % 5);
    const len = 3 + (i % 4);
    s.line(x, y, x + len, y - (i % 2), i % 3 ? C.YELLOW : C.ORANGE);
  }
}

function bar(s, x, y1, y2, w = 3) {
  s.rect(x, y1, w, y2 - y1, C.MGREY);
  s.rect(x, y1, 1, y2 - y1, C.LGREY);
  s.rect(x + w - 1, y1, 1, y2 - y1, C.BLACK);
}

function drawPlaque(s, text) {
  const w = text.length * 8 + 8;
  const x = Math.round((CAGE.left + CAGE.right) / 2 - w / 2);
  s.rect(x, 90, w, 10, C.BROWN);
  s.frame(x, 90, w, 10, C.YELLOW);
  s.text(text, x + 4, 91, C.YELLOW);
}

/** A cork board with one sheet of paper pinned to it: a red title, then one cheese per row. */
function drawBoard(s, { title, names }) {
  const { x, y, w, h } = BOARD;
  s.rect(x, y, w, h, C.BROWN);
  s.rect(x, y, w, 1, C.ORANGE);
  s.rect(x, y + h - 1, w, 1, C.BLACK);
  s.rect(x + 3, y + 3, w - 6, h - 6, C.ORANGE);
  for (let i = 0; i < 70; i++) {
    s.rect(x + 4 + ((i * 37) % (w - 8)), y + 4 + ((i * 23) % (h - 8)), 1, 1, i % 2 ? C.BROWN : C.YELLOW);
  }
  const px = x + 7;
  const py = y + 6;
  const pw = w - 14;
  const ph = h - 12;
  s.rect(px + 2, py + 2, pw, ph, C.BROWN);
  s.rect(px, py, pw, ph, C.LGREY);
  s.textCentered(title, px + pw / 2, py + 2, C.RED);
  s.rect(px + 6, py + 11, pw - 12, 1, C.RED);
  names.forEach((name, i) => {
    s.rect(px + 5, py + 18 + i * 10, 2, 2, C.DGREY);
    s.text(name, px + 11, py + 15 + i * 10, C.BLACK);
  });
  for (const pinX of [px + 3, px + pw - 6]) {
    s.rect(pinX, py + 3, 3, 3, C.RED);
    s.rect(pinX, py + 3, 1, 1, C.PINK);
  }
}

/**
 * @param {'one'|'two'} kind one man (the original) or two (he has company now)
 */
export function createCage(kind) {
  const two = kind === 'two';
  const menX = two ? { first: 43, second: 103 } : { first: 73 };
  const frontBars = two ? [14, 63, 81, 132] : [14, 38, 60, 86, 110, 134];
  let layers = null;
  let dyn = null;
  let boardLayer = null;

  const build = () => {
    const bg = canvasScreen(VIGNETTE_W, VIGNETTE_H);
    drawWall(bg);
    // Back bars, visible between the men
    for (let x = CAGE.left + 8; x < CAGE.right - 6; x += 14) bar(bg, x, CAGE.top + 3, CAGE.bottom, 2);
    drawStraw(bg);
    drawPlaque(bg, two ? 'NOW TWO EXHIBITS' : 'DO NOT FEED');

    const fg = canvasScreen(VIGNETTE_W, VIGNETTE_H);
    // Frame: top and bottom rails, posts, front bars and a crossbar with a padlock
    for (const [y, h] of [[CAGE.top, 4], [CAGE.bottom - 2, 3]]) {
      fg.rect(CAGE.left - 2, y, CAGE.right - CAGE.left + 6, h, C.MGREY);
      fg.rect(CAGE.left - 2, y, CAGE.right - CAGE.left + 6, 1, C.LGREY);
      fg.rect(CAGE.left - 2, y + h - 1, CAGE.right - CAGE.left + 6, 1, C.BLACK);
    }
    bar(fg, CAGE.left - 2, CAGE.top, CAGE.bottom + 1, 4);
    bar(fg, CAGE.right, CAGE.top, CAGE.bottom + 1, 4);
    for (const x of frontBars) bar(fg, x, CAGE.top + 4, CAGE.bottom - 2, 3);
    fg.rect(CAGE.left, 68, CAGE.right - CAGE.left, 2, C.MGREY);
    fg.rect(CAGE.left, 68, CAGE.right - CAGE.left, 1, C.LGREY);
    const lockX = two ? 69 : 82;
    fg.rect(lockX, 70, 8, 7, C.YELLOW);
    fg.rect(lockX, 76, 8, 1, C.ORANGE);
    fg.rect(lockX + 3, 72, 2, 3, C.BLACK);
    fg.rect(lockX + 1, 66, 1, 4, C.LGREY);
    fg.rect(lockX + 6, 66, 1, 4, C.LGREY);
    fg.rect(lockX + 1, 65, 6, 1, C.LGREY);
    // Straw tufts hiding the boots
    for (let i = 0; i < 26; i++) {
      const x = CAGE.left + 6 + ((i * 29) % (CAGE.right - CAGE.left - 14));
      fg.line(x, FLOOR + 1 + (i % 3), x + 3 + (i % 3), FLOOR - 2 - (i % 2), i % 2 ? C.YELLOW : C.ORANGE);
    }
    layers = { bg: bg.canvas, fg: fg.canvas };
    dyn = canvasScreen(VIGNETTE_W, VIGNETTE_H);
  };

  return {
    width: VIGNETTE_W,
    height: VIGNETTE_H,
    /**
     * @param {Screen} screen target
     * @param {number} x left edge on the target
     * @param {number} y top edge on the target
     * @param {{t:number, age?:number, talking?:boolean, board?:{title:string, names:string[]}|null}} state age is ms
     *   since the view appeared; board is what to pin on the notice board
     */
    draw(screen, x, y, state) {
      if (!layers) build();
      const { t, talking = false, age = Infinity, board = null } = state;
      const shown = board ?? { title: 'NOTICES', names: [] };
      const key = `${shown.title}|${shown.names.join('|')}`;
      if (boardLayer?.key !== key) {
        const layer = canvasScreen(VIGNETTE_W, VIGNETTE_H);
        drawBoard(layer, shown);
        boardLayer = { key, canvas: layer.canvas };
      }
      const top = FLOOR - MAN_H;
      dyn.ctx.clearRect(0, 0, VIGNETTE_W, VIGNETTE_H);
      drawTorch(dyn, 155, 34, t);
      drawHipster(dyn, menX.first, top, ORIGINAL, { t, talking, phase: 0 });
      if (two) {
        const slide = Number.isFinite(age) ? 1 - clamp01(age / SLIDE_MS) : 0;
        const eased = slide * slide * SLIDE_PX;
        dyn.clipped(CAGE.left + 2, CAGE.top, CAGE.right - CAGE.left - 2, CAGE.bottom - CAGE.top, () => {
          drawHipster(dyn, menX.second + Math.round(eased), top, PLAYER, { t, talking: false, phase: 2.1 });
        });
      }
      screen.blit(layers.bg, x, y);
      screen.blit(boardLayer.canvas, x, y);
      screen.blit(dyn.canvas, x, y);
      screen.blit(layers.fg, x, y);
    },
  };
}

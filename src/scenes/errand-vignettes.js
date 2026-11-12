// The "second exhibit" jokes of the errands, in the same 312x100 format as the cage: a hipster chest-deep in a vat of
// grape juice (Mr Wineley's) or wedged in a giant toaster (Mr Crumbley's), with a chalkboard of clues beside him.
// The first picture shows one man, the second has the player dropping in next to him. The static layers are rendered
// once and the men, juice and crumbs are redrawn each frame. Everything touching the DOM is lazy, so Node can import this.
import { C } from '../render/palette.js';
import { PLAYER, VIGNETTE_H, VIGNETTE_W, canvasScreen, clamp01, drawHipster, drawTorch, drawWall } from './cage.js';

const TOP = 10; // top of each man's hat
const BOARD = { x: 162, y: 2, w: 148, h: 94 };
const DROP_MS = 700;
const DROP_PX = 90;
const BURST_MS = 520;

/** The vat's first resident: a mustard beanie, brown beard, cyan plaid. */
const JUICE_MAN = {
  beanie: C.YELLOW,
  rib: C.ORANGE,
  hair: C.ORANGE,
  hairLight: C.YELLOW,
  hairShade: C.BROWN,
  beard: C.BROWN,
  streak: C.ORANGE,
  beardLen: 44,
  stache: C.BROWN,
  shirt: { base: C.CYAN, stripe: C.BLUE, line: C.WHITE },
  tote: false,
};

/** The toaster's: a purple beanie and a red check. */
const TOAST_MAN = {
  beanie: C.PURPLE,
  rib: C.PINK,
  hair: C.BROWN,
  hairLight: C.ORANGE,
  hairShade: C.BROWN,
  beard: C.ORANGE,
  streak: C.YELLOW,
  beardLen: 42,
  stache: C.ORANGE,
  shirt: { base: C.RED, stripe: C.BROWN, line: C.PINK },
  tote: false,
};

/** One chalkboard: a yellow heading, a chalk rule, then one entry per row, on a slate with a wooden frame and ledge. */
function drawChalkboard(s, { title, names }, frame) {
  const { x, y, w, h } = BOARD;
  s.rect(x, y, w, h, frame);
  s.rect(x, y, w, 1, C.ORANGE);
  s.rect(x, y + h - 1, w, 1, C.BLACK);
  const sx = x + 5;
  const sy = y + 3;
  const sw = w - 10;
  const sh = h - 13;
  s.rect(sx, sy, sw, sh, C.BLACK);
  for (let i = 0; i < 46; i++) {
    s.rect(sx + 3 + ((i * 41) % (sw - 6)), sy + 3 + ((i * 29) % (sh - 6)), 1 + (i % 3 === 0 ? 1 : 0), 1, C.DGREY);
  }
  s.textCentered(title, sx + sw / 2, sy + 3, C.YELLOW);
  for (let dx = 6; dx < sw - 6; dx += 4) s.rect(sx + dx, sy + 13, 2, 1, C.LGREY);
  names.forEach((name, i) => {
    s.rect(sx + 7, sy + 20 + i * 10, 2, 2, C.LGREY);
    s.text(name, sx + 13, sy + 17 + i * 10, C.WHITE);
  });
  // Ledge with a stub of chalk and a duster
  s.rect(x + 3, y + h - 9, w - 6, 5, C.ORANGE);
  s.rect(x + 3, y + h - 9, w - 6, 1, C.YELLOW);
  s.rect(x + 14, y + h - 11, 7, 2, C.WHITE);
  s.rect(x + w - 30, y + h - 12, 14, 3, C.MGREY);
  s.rect(x + w - 30, y + h - 12, 14, 1, C.LGREY);
}

/** Grape juice or crumbs thrown up where the player lands. */
function drawBurst(s, cx, y0, age, colours) {
  const u = (age - DROP_MS) / BURST_MS;
  if (!(u > 0 && u < 1)) return;
  for (let i = 0; i < 12; i++) {
    const height = 12 + ((i * 7) % 14);
    const px = cx + Math.round((i - 5.5) * (3 + (i % 2)) * (0.4 + u));
    const py = y0 - Math.round(height * 4 * u * (1 - u));
    s.rect(px, py, 2, 2, colours[i % colours.length]);
  }
}

// ---------------------------------------------------------------- the vat

const VAT = { left: 3, right: 143, back: 58, surface: 62, front: 67, rim: 72, bottom: 90 };

function drawVatBackground(s) {
  drawWall(s);
  const { left, right, back, surface, rim, bottom } = VAT;
  // Far side of the tub: wooden staves, then the juice
  s.rect(left, back, right - left, surface - back + 1, C.BROWN);
  s.rect(left, back, right - left, 1, C.ORANGE);
  for (let x = left + 6; x < right; x += 10) s.rect(x, back + 1, 1, surface - back, C.BLACK);
  s.rect(left + 3, surface, right - left - 6, rim - surface, C.PURPLE);
  s.rect(left + 3, surface, right - left - 6, 1, C.BLACK);
  // Shadow under the tub
  s.rect(left - 1, bottom, right - left + 2, 2, C.BLACK);
}

function drawVatFront(s, plaque) {
  const { left, right, back, rim, bottom } = VAT;
  // Near staves with a lit lip, two iron hoops and the plaque
  s.rect(left, rim, right - left, bottom - rim, C.ORANGE);
  for (let x = left + 7; x < right; x += 10) {
    s.rect(x, rim, 1, bottom - rim, C.BROWN);
    s.rect(x + 1, rim, 1, bottom - rim, C.YELLOW);
  }
  s.rect(left, rim, right - left, 2, C.YELLOW);
  s.rect(left, rim + 2, right - left, 1, C.BROWN);
  for (const hy of [rim + 4, bottom - 4]) {
    s.rect(left, hy, right - left, 3, C.MGREY);
    s.rect(left, hy, right - left, 1, C.LGREY);
    s.rect(left, hy + 2, right - left, 1, C.BLACK);
  }
  s.rect(left, bottom - 1, right - left, 1, C.BLACK);
  // Sides of the tub, standing proud of the juice
  for (const sx of [left - 1, right - 4]) {
    s.rect(sx, back, 5, bottom - back, C.ORANGE);
    s.rect(sx + 1, back, 1, bottom - back, C.YELLOW);
    s.rect(sx + 4, back, 1, bottom - back, C.BROWN);
  }
  const w = plaque.length * 8 + 6;
  const px = Math.round((left + right) / 2 - w / 2);
  s.rect(px, rim + 8, w, 10, C.BLACK);
  s.frame(px, rim + 8, w, 10, C.YELLOW);
  s.text(plaque, px + 3, rim + 9, C.YELLOW);
}

/** The juice in front of the men: ripples, a few bobbing grapes, so they stand in it rather than behind it. */
function drawJuiceFront(s, t) {
  const { left, right, front, rim } = VAT;
  s.rect(left + 3, front, right - left - 6, rim - front, C.PURPLE);
  s.rect(left + 3, front, right - left - 6, 1, C.LBLUE);
  const span = right - left - 24;
  for (let k = 0; k < 7; k++) {
    const x = left + 8 + ((k * 23 + Math.floor(t / 70)) % span);
    s.rect(x, front + 1 + ((k * 3) % 4), 6, 1, C.LBLUE);
  }
  for (let k = 0; k < 4; k++) {
    const x = left + 16 + k * 31 + Math.round(Math.sin(t / 900 + k * 2) * 4);
    const y = front + 1 + ((k * 2) % 3) + Math.round(Math.sin(t / 420 + k));
    s.rect(x, y, 4, 4, C.BLACK);
    s.rect(x + 1, y, 2, 3, C.PURPLE);
    s.rect(x + 1, y, 1, 1, C.PINK);
  }
}

// ---------------------------------------------------------------- the toaster

const TOASTER = { left: 3, right: 143, top: 58, lip: 70, bottom: 92 };
const SLOTS = [43, 103];
const SLOT_HALF = 27;

function drawToasterBackground(s) {
  // Tiled wall and a worktop
  s.rect(0, 0, VIGNETTE_W, VIGNETTE_H, C.LGREY);
  for (let row = 0; row * 10 < 94; row++) {
    const off = row % 2 ? 7 : 0;
    for (let x = -off; x < VIGNETTE_W; x += 14) {
      s.rect(x + 1, row * 10 + 1, 13, 9, C.YELLOW);
      s.rect(x + 1, row * 10 + 1, 13, 1, C.LGREEN);
      s.rect(x + 1, row * 10 + 9, 13, 1, C.ORANGE);
    }
  }
  s.rect(0, 94, VIGNETTE_W, 6, C.BROWN);
  s.rect(0, 94, VIGNETTE_W, 1, C.ORANGE);
  const { left, right, top, lip } = TOASTER;
  // Back of the toaster top: chrome rim, then the black slots
  s.rect(left, top, right - left, lip - top + 2, C.MGREY);
  s.rect(left, top, right - left, 1, C.LGREY);
  for (const cx of SLOTS) {
    s.rect(cx - SLOT_HALF - 2, top + 3, SLOT_HALF * 2 + 4, lip - top - 2, C.DGREY);
    s.rect(cx - SLOT_HALF, top + 4, SLOT_HALF * 2, lip - top - 3, C.BLACK);
  }
}

function drawToasterFront(s, { plaque, leverDown }) {
  const { left, right, lip, bottom } = TOASTER;
  // Chrome front with bright and dark bands, feet, a dial and a pilot light
  s.rect(left, lip, right - left, bottom - lip, C.LGREY);
  s.rect(left, lip, right - left, 2, C.WHITE);
  s.rect(left, lip + 2, right - left, 1, C.MGREY);
  for (const x of [left + 2, right - 5]) {
    s.rect(x, lip, 3, bottom - lip, C.WHITE);
    s.rect(x + 3, lip, 1, bottom - lip, C.MGREY);
  }
  s.rect(left, bottom - 2, right - left, 2, C.MGREY);
  s.rect(left, bottom - 1, right - left, 1, C.DGREY);
  for (const x of [left + 6, right - 20]) {
    s.rect(x, bottom, 14, 2, C.BLACK);
    s.rect(x + 1, bottom, 12, 1, C.DGREY);
  }
  s.textCentered('BREAD-O-MATIC', (left + right) / 2, lip + 3, C.BLACK);
  const w = plaque.length * 8 + 6;
  const px = Math.round((left + right) / 2 - w / 2);
  s.rect(px, lip + 12, w, 9, C.RED);
  s.frame(px, lip + 12, w, 9, C.YELLOW);
  s.text(plaque, px + 3, lip + 12, C.YELLOW);
  s.ellipse(left + 18, lip + 16, 4, 4, C.DGREY);
  s.ellipse(left + 18, lip + 16, 2, 2, C.LGREY);
  s.rect(left + 18, lip + 12, 1, 4, C.BLACK);
  s.rect(right - 20, lip + 14, 4, 4, C.GREEN);
  s.rect(right - 20, lip + 14, 1, 1, C.LGREEN);
  // Lever on the right-hand side: down while there is toast to cook
  s.rect(right, lip - 6, 6, 18, C.MGREY);
  s.rect(right, lip - 6, 1, 18, C.LGREY);
  s.rect(right + 6, lip - 10, 4, 24, C.BLACK);
  const knob = leverDown ? lip + 8 : lip - 8;
  s.rect(right + 4, knob, 8, 5, C.RED);
  s.rect(right + 4, knob, 8, 1, C.PINK);
  s.rect(right + 4, knob + 4, 8, 1, C.BLACK);
}

function drawElements(s, cx, t, lit) {
  const { top, lip } = TOASTER;
  const flicker = Math.floor(t / 140 + cx) % 3;
  const hot = lit ? (flicker === 0 ? C.YELLOW : C.PINK) : C.DGREY;
  for (const x of [cx - SLOT_HALF, cx + SLOT_HALF - 3]) {
    s.rect(x, top + 5, 3, lip - top - 4, hot);
    s.rect(x + (x < cx ? 0 : 2), top + 5, 1, lip - top - 4, lit ? C.ORANGE : C.BLACK);
  }
}

// ---------------------------------------------------------------- the scenes

const THEMES = {
  vat: {
    man: JUICE_MAN,
    frame: C.BROWN,
    burst: [C.PURPLE, C.LBLUE, C.PINK],
    plaque: { one: 'DO NOT STIR', two: 'EXTRA PULP' },
  },
  toaster: {
    man: TOAST_MAN,
    frame: C.RED,
    burst: [C.YELLOW, C.ORANGE, C.WHITE],
    plaque: { one: 'ONE SLICE', two: 'TWO SLICE' },
  },
};

/**
 * @param {'vat'|'toaster'} setting where the exhibits are kept
 * @param {'one'|'two'} kind one man, or two once the player has joined him
 */
export function createErrandVignette(setting, kind) {
  const theme = THEMES[setting];
  const vat = setting === 'vat';
  const two = kind === 'two';
  const plaque = theme.plaque[kind];
  const menX = vat ? (two ? [43, 103] : [73]) : SLOTS;
  let layers = null;
  let dyn = null;
  let boardLayer = null;

  const build = () => {
    const bg = canvasScreen(VIGNETTE_W, VIGNETTE_H);
    const fg = canvasScreen(VIGNETTE_W, VIGNETTE_H);
    if (vat) {
      drawVatBackground(bg);
      drawVatFront(fg, plaque);
    } else {
      drawToasterBackground(bg);
      drawToasterFront(fg, { plaque, leverDown: two });
    }
    layers = { bg: bg.canvas, fg: fg.canvas };
    dyn = canvasScreen(VIGNETTE_W, VIGNETTE_H);
  };

  return {
    width: VIGNETTE_W,
    height: VIGNETTE_H,
    /**
     * @param {import('../render/screen.js').Screen} screen target
     * @param {number} x left edge on the target
     * @param {number} y top edge on the target
     * @param {{t:number, age?:number, talking?:boolean, board?:{title:string, names:string[]}|null}} state age is ms
     *   since the view appeared; board is what to chalk up
     */
    draw(screen, x, y, state) {
      if (!layers) build();
      const { t, talking = false, age = Infinity, board = null } = state;
      const shown = board ?? { title: 'TODAY:', names: [] };
      const key = `${shown.title}|${shown.names.join('|')}`;
      if (boardLayer?.key !== key) {
        const layer = canvasScreen(VIGNETTE_W, VIGNETTE_H);
        drawChalkboard(layer, shown, theme.frame);
        boardLayer = { key, canvas: layer.canvas };
      }
      dyn.ctx.clearRect(0, 0, VIGNETTE_W, VIGNETTE_H);
      if (vat) drawTorch(dyn, 155, 34, t);
      else SLOTS.forEach((cx, i) => drawElements(dyn, cx, t, i === 0 || two));
      drawHipster(dyn, menX[0], TOP, theme.man, { t, talking, phase: 0 });
      let landed = menX[0];
      if (two) {
        const fall = Number.isFinite(age) ? 1 - clamp01(age / DROP_MS) : 0;
        landed = menX[1];
        drawHipster(dyn, menX[1], TOP - Math.round(fall * fall * DROP_PX), PLAYER, { t, talking: false, phase: 2.1 });
      }
      if (vat) drawJuiceFront(dyn, t);
      if (two && Number.isFinite(age)) drawBurst(dyn, landed, vat ? VAT.front : TOASTER.lip, age, theme.burst);
      screen.blit(layers.bg, x, y);
      screen.blit(boardLayer.canvas, x, y);
      screen.blit(dyn.canvas, x, y);
      screen.blit(layers.fg, x, y);
    },
  };
}

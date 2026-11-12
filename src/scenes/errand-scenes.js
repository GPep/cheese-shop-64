// Pixel-art interiors for the errand shops (the wine merchant, the bakery). Each supplies a static background,
// a counter and a little animation; the keeper is Mr Rindley again, in a costume. An unknown scene id falls
// back to the wine merchant, so a new errand in the data never crashes the game.
import { C } from '../render/palette.js';
import { SCENE_W as W, SCENE_H as H, offscreen, drawMonger, shelf } from './cheese-shop.js';
import { plaque } from './bonus-scenes.js';

function bottle(s, x, body, foil) {
  s.rect(x, 48, 6, 12, body);
  s.rect(x + 2, 40, 2, 8, body);
  s.rect(x + 1, 38, 4, 3, foil);
  s.rect(x + 1, 50, 1, 7, C.WHITE);
}

function loaf(s, cx, y, w) {
  s.ellipse(cx, y, w, 5, C.BROWN);
  s.ellipse(cx, y - 1, w - 1, 4, C.ORANGE);
  for (const dx of [-w / 2, 0, w / 2]) s.line(Math.round(cx + dx - 2), y - 3, Math.round(cx + dx + 1), y, C.YELLOW);
}

function baguette(s, x, y) {
  s.line(x, y, x + 12, y - 14, C.BROWN, 4);
  s.line(x + 1, y - 1, x + 12, y - 13, C.ORANGE, 2);
}

function cellarBricks(s) {
  s.rect(0, 0, W, 64, C.BLACK);
  for (let row = 0, y = 0; y < 64; row++, y += 8) {
    const off = row % 2 ? 10 : 0;
    for (let x = -off; x < W; x += 20) s.rect(x + 1, y + 1, 18, 6, (row * 7 + x) % 5 === 0 ? C.PURPLE : C.BROWN);
  }
}

// ------------------------------------------------------------------ the wine merchant

const wine = {
  costume: 'vintner',
  bg(s, theme) {
    cellarBricks(s);
    plaque(s, theme.place, { fill: C.BLACK, border: C.RED, ink: C.PINK });

    // a wine rack, every hole stocked with the end of a bottle
    s.rect(6, 14, 58, 44, C.BLACK);
    const ends = [C.GREEN, C.RED, C.LGREEN, C.PURPLE, C.YELLOW];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const cx = 14 + col * 14;
        const cy = 20 + row * 11;
        s.ellipse(cx, cy, 4, 4, ends[(row * 3 + col * 2) % ends.length]);
        s.rect(cx - 2, cy - 2, 1, 1, C.WHITE);
        s.rect(cx, cy, 1, 1, C.BLACK);
      }
    }
    for (let i = 0; i < 5; i++) s.rect(6 + i * 14, 14, 2, 44, C.ORANGE);
    for (let j = 0; j < 5; j++) s.rect(6, 14 + j * 11, 58, 2, C.ORANGE);

    // a chalkboard that is lying
    s.rect(140, 14, 52, 20, C.BROWN);
    s.rect(142, 16, 48, 16, C.DGREY);
    s.text('OPEN', 146, 18, C.WHITE);
    s.text('(ISH)', 146, 25, C.YELLOW);

    // a barrel with a tap
    s.ellipse(168, 46, 14, 14, C.BROWN);
    s.ellipse(168, 46, 12, 12, C.ORANGE);
    s.ellipse(168, 46, 7, 7, C.BROWN);
    s.ellipse(168, 46, 6, 6, C.ORANGE);
    s.rect(167, 45, 3, 5, C.LGREY);
    s.rect(165, 50, 7, 2, C.LGREY);
  },
  fg(s) {
    // a counter built from barrel staves
    s.rect(0, 60, W, 1, C.YELLOW);
    s.rect(0, 61, W, 4, C.ORANGE);
    s.rect(0, 65, W, 1, C.BROWN);
    s.rect(0, 66, W, 34, C.BROWN);
    for (let x = 0; x < W; x += 12) s.rect(x, 66, 1, 34, C.BLACK);
    for (const y of [72, 90]) {
      s.rect(0, y, W, 3, C.DGREY);
      s.rect(0, y, W, 1, C.MGREY);
    }
    s.rect(0, 98, W, 2, C.BLACK);

    bottle(s, 18, C.GREEN, C.RED);
    bottle(s, 28, C.LGREEN, C.YELLOW);
    bottle(s, 38, C.GREEN, C.WHITE);
    // a glass of something red
    s.ellipse(190, 53, 5, 5, C.LGREY);
    s.ellipse(190, 54, 4, 4, C.PURPLE);
    s.rect(189, 57, 2, 3, C.LGREY);
    s.rect(186, 59, 8, 1, C.LGREY);
  },
  back() {},
  front(s, t) {
    const drip = Math.floor(t / 180) % 8;
    s.rect(169, 53 + drip, 1, 2, C.PURPLE);
  },
};

// ------------------------------------------------------------------------- the bakery

const bakery = {
  costume: 'baker',
  bg(s, theme) {
    s.rect(0, 0, W, 64, C.YELLOW);
    for (let x = 0; x < W; x += 10) s.rect(x, 0, 1, 64, C.ORANGE);
    for (let y = 0; y < 64; y += 10) s.rect(0, y, W, 1, C.ORANGE);
    plaque(s, theme.place, { fill: C.BROWN, border: C.WHITE, ink: C.YELLOW });

    // shelves of loaves and baguettes
    shelf(s, 6, 52, 58);
    shelf(s, 6, 34, 58);
    loaf(s, 18, 48, 9);
    loaf(s, 42, 48, 9);
    baguette(s, 52, 50);
    baguette(s, 8, 32);
    baguette(s, 22, 32);
    loaf(s, 48, 30, 8);

    // a chalkboard that is optimistic
    s.rect(142, 12, 52, 20, C.BROWN);
    s.rect(144, 14, 48, 16, C.DGREY);
    s.text('FRESH', 148, 16, C.WHITE);
    s.text('MAYBE', 148, 23, C.YELLOW);

    // a brick oven
    s.rect(142, 34, 52, 26, C.RED);
    for (let y = 34; y < 60; y += 5) s.rect(142, y, 52, 1, C.BROWN);
    for (let y = 34, row = 0; y < 60; y += 5, row++) for (let x = 142 + (row % 2) * 6; x < 194; x += 12) s.rect(x, y, 1, 5, C.BROWN);
    s.ellipse(168, 49, 12, 11, C.BLACK);
    s.rect(156, 49, 24, 11, C.BLACK);
  },
  fg(s) {
    s.rect(0, 60, W, 1, C.WHITE);
    s.rect(0, 61, W, 4, C.LGREY);
    s.rect(0, 65, W, 1, C.MGREY);
    s.rect(0, 66, W, 34, C.ORANGE);
    for (let x = 4; x < W - 8; x += 48) {
      s.rect(x, 71, 40, 24, C.BROWN);
      s.frame(x, 71, 40, 24, C.BLACK);
      s.rect(x + 3, 74, 34, 1, C.YELLOW);
    }
    s.rect(0, 98, W, 2, C.BLACK);

    // a basket of bread
    s.rect(14, 52, 36, 9, C.BROWN);
    for (let x = 16; x < 48; x += 4) s.rect(x, 54, 1, 6, C.ORANGE);
    s.rect(14, 52, 36, 1, C.ORANGE);
    baguette(s, 18, 54);
    baguette(s, 30, 54);
    loaf(s, 44, 52, 7);
    // a till, and a bun on a plate
    s.rect(176, 49, 20, 11, C.DGREY);
    s.rect(178, 51, 8, 3, C.YELLOW);
    s.rect(188, 51, 6, 3, C.RED);
    s.frame(176, 49, 20, 11, C.BLACK);
    s.rect(138, 58, 22, 2, C.WHITE);
    s.ellipse(149, 56, 7, 4, C.ORANGE);
    s.rect(145, 54, 4, 1, C.YELLOW);
  },
  back() {},
  front(s, t) {
    // the oven fire
    const flick = Math.floor(t / 110) % 3;
    for (const [dx, h] of [[-6, 4], [-1, 7], [4, 5]]) {
      const hh = h + ((flick + dx + 6) % 3);
      s.rect(168 + dx - 1, 59 - hh, 3, hh, C.ORANGE);
      s.rect(168 + dx, 59 - hh, 1, hh - 1, C.YELLOW);
    }
  },
};

const SCENES = { wine, bakery };

/**
 * @param {{id: string, scene?: string, place: string, name?: string}} theme the theme object from the errandStart event
 */
export function createErrandScene(theme) {
  const art = SCENES[theme.scene] ?? wine;
  const label = String(theme.place ?? theme.name ?? '').toUpperCase();
  let layers = null;
  const back = offscreen();
  const front = offscreen();

  const build = () => {
    const bg = offscreen();
    art.bg(bg, { ...theme, place: label });
    const fg = offscreen();
    art.fg(fg);
    layers = { bg: bg.canvas, fg: fg.canvas };
  };

  return {
    width: W,
    height: H,
    /** @param {{t:number, talking:boolean, mood:string}} state */
    draw(screen, x, y, state) {
      if (!layers) build();
      back.ctx.clearRect(0, 0, W, H);
      art.back(back, state.t);
      drawMonger(back, state.t, { ...state, costume: art.costume });
      front.ctx.clearRect(0, 0, W, H);
      art.front(front, state.t);
      screen.blit(layers.bg, x, y);
      screen.blit(back.canvas, x, y);
      screen.blit(layers.fg, x, y);
      screen.blit(front.canvas, x, y);
    },
  };
}

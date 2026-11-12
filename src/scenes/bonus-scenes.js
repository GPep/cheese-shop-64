// Pixel-art backdrops for the bonus duels. Each theme supplies a static background and counter plus
// animated pieces (flames, bats, stars, bubbles); the foe is Mr Rindley again, in a costume.
// An unknown theme id falls back to the dungeon, so a new theme in the data never crashes the game.
import { C } from '../render/palette.js';
import { ellipsise } from '../render/screen.js';
import { SCENE_W as W, SCENE_H as H, offscreen, drawMonger, wheel, wedge } from './cheese-shop.js';

const COUNTER_TOP = 60;

export function bricks(s, { fill, mortar, light, alt }, y1 = COUNTER_TOP + 4, bw = 20, bh = 8) {
  s.rect(0, 0, W, y1, mortar);
  for (let row = 0, y = 0; y < y1; row++, y += bh) {
    const off = row % 2 ? bw / 2 : 0;
    for (let col = 0, x = -off; x < W; col++, x += bw) {
      const colour = alt !== undefined && (row * 7 + col * 13) % 5 === 0 ? alt : fill;
      s.rect(x + 1, y + 1, bw - 2, bh - 2, colour);
      if (light !== undefined) s.rect(x + 1, y + 1, bw - 2, 1, light);
    }
  }
}

export function plaque(s, text, { fill, border, ink }, y = 1) {
  const label = ellipsise(text, 22);
  const w = label.length * 8 + 10;
  const x = Math.round((W - w) / 2);
  s.rect(x, y, w, 10, fill);
  s.frame(x, y, w, 10, border);
  s.text(label, x + 5, y + 1, ink);
}

function flame(s, x, y, t, k = 0) {
  const h = 3 + (Math.floor(t / 100 + k * 3) % 3);
  s.rect(x - 1, y - h + 1, 3, h - 1, C.ORANGE);
  s.rect(x, y - h, 1, h, C.YELLOW);
  s.rect(x, y - 2, 1, 2, C.WHITE);
}

function skull(s, x, y) {
  s.rect(x + 1, y, 6, 5, C.WHITE);
  s.rect(x, y + 1, 8, 3, C.WHITE);
  s.rect(x + 1, y + 2, 2, 2, C.BLACK);
  s.rect(x + 5, y + 2, 2, 2, C.BLACK);
  s.rect(x + 3, y + 4, 2, 1, C.BLACK);
  s.rect(x + 2, y + 5, 4, 2, C.WHITE);
  s.rect(x + 3, y + 5, 1, 2, C.BLACK);
  s.rect(x + 5, y + 5, 1, 1, C.BLACK);
}

function web(s, flip) {
  const X = (x) => (flip ? W - 1 - x : x);
  const colour = C.MGREY;
  s.line(X(0), 0, X(16), 0, colour);
  s.line(X(0), 0, X(0), 16, colour);
  s.line(X(0), 0, X(12), 12, colour);
  s.line(X(6), 0, X(5), 5, colour);
  s.line(X(5), 5, X(0), 6, colour);
  s.line(X(12), 0, X(9), 9, colour);
  s.line(X(9), 9, X(0), 12, colour);
}

// ------------------------------------------------------------------ the crypt

const crypt = {
  costume: 'vampire',
  bg(s, theme) {
    bricks(s, { fill: C.DGREY, mortar: C.BLACK, light: C.MGREY });
    for (const wx of [10, 168]) {
      s.ellipse(wx + 11, 26, 12, 11, C.BLACK);
      s.rect(wx - 1, 26, 24, 26, C.BLACK);
      s.ellipse(wx + 11, 26, 10, 9, C.BLUE);
      s.rect(wx + 1, 26, 20, 24, C.BLUE);
      s.rect(wx + 10, 17, 2, 33, C.BLACK);
      s.rect(wx + 1, 38, 20, 2, C.BLACK);
    }
    s.ellipse(25, 28, 3, 3, C.WHITE);
    s.ellipse(24, 27, 2, 2, C.LGREY);
    s.rect(14, 24, 1, 1, C.WHITE);
    s.rect(16, 44, 1, 1, C.WHITE);
    s.rect(176, 30, 1, 1, C.WHITE);
    s.rect(184, 44, 1, 1, C.WHITE);
    web(s, false);
    web(s, true);
    plaque(s, theme.place, { fill: C.BLACK, border: C.PURPLE, ink: C.LGREEN });

    // A coffin, stocked with cheese.
    for (let y = 0; y < 32; y++) {
      const half = y < 6 ? 5 + y : 11 - Math.floor(((y - 6) * 6) / 26);
      s.rect(100 + 44 - half, 28 + y, half * 2, 1, C.BROWN);
      s.rect(100 + 44 - half, 28 + y, 1, 1, C.ORANGE);
      s.rect(100 + 43 + half, 28 + y, 1, 1, C.ORANGE);
    }
    s.rect(143, 34, 2, 14, C.ORANGE);
    s.rect(139, 38, 10, 2, C.ORANGE);
  },
  fg(s) {
    s.rect(0, COUNTER_TOP, W, 1, C.WHITE);
    s.rect(0, COUNTER_TOP + 1, W, 4, C.LGREY);
    s.rect(0, COUNTER_TOP + 5, W, 1, C.MGREY);
    s.rect(0, 66, W, 34, C.DGREY);
    for (let x = 0; x < W; x += 20) {
      s.rect(x, 66, 1, 34, C.BLACK);
      s.rect(x + 1, 66, 1, 34, C.MGREY);
    }
    for (const x of [20, 70, 120, 170]) skull(s, x + 6, 76);
    s.rect(0, 98, W, 2, C.BLACK);
    // candelabra
    s.rect(20, 56, 10, 4, C.LGREY);
    s.rect(24, 46, 2, 10, C.LGREY);
    s.rect(14, 46, 22, 2, C.LGREY);
    for (const x of [14, 24, 34]) s.rect(x, 40, 2, 6, C.WHITE);
    // a cheese with a face
    wheel(s, 163, 50, 14, 6, 'emmental');
    s.rect(156, 48, 3, 3, C.BLACK);
    s.rect(165, 48, 3, 3, C.BLACK);
    s.rect(159, 54, 6, 1, C.BLACK);
  },
  back() {},
  front(s, t) {
    for (const [x, k] of [[15, 0], [25, 1], [35, 2]]) flame(s, x, 40, t, k);
    for (let k = 0; k < 2; k++) {
      const x = ((t / 40 + k * 90) % 230) - 15;
      const y = 22 + Math.sin(t / 320 + k * 2) * 9 + k * 8;
      const up = Math.floor(t / 130 + k) % 2 === 0;
      s.rect(x, y, 2, 2, C.BLACK);
      s.rect(x - 3, y + (up ? -1 : 1), 3, 1, C.BLACK);
      s.rect(x + 2, y + (up ? -1 : 1), 3, 1, C.BLACK);
    }
  },
};

// ---------------------------------------------------------------- the dungeon

const dungeon = {
  costume: 'hooded',
  bg(s, theme) {
    bricks(s, { fill: C.ORANGE, mortar: C.BROWN, alt: C.DGREY });
    // a barred cell window with something looking out
    s.rect(8, 16, 34, 30, C.MGREY);
    s.rect(10, 18, 30, 26, C.BLACK);
    for (let x = 14; x < 40; x += 7) s.rect(x, 18, 2, 26, C.MGREY);
    s.rect(18, 30, 2, 2, C.WHITE);
    s.rect(28, 30, 2, 2, C.WHITE);
    // chains, and a skeleton with a poor attitude to captivity
    for (const cx of [62, 138]) {
      for (let y = 0; y < 22; y += 4) {
        s.rect(cx, y, 2, 3, C.LGREY);
        s.rect(cx - 1, y + 1, 4, 1, C.MGREY);
      }
    }
    skull(s, 172, 22);
    s.rect(175, 30, 2, 18, C.LGREY);
    for (let i = 0; i < 3; i++) s.rect(170, 33 + i * 4, 12, 1, C.LGREY);
    s.line(168, 18, 171, 36, C.MGREY);
    s.line(184, 18, 181, 36, C.MGREY);
    s.rect(166, 16, 4, 3, C.MGREY);
    s.rect(182, 16, 4, 3, C.MGREY);
    // the sign, hung from the chains
    plaque(s, theme.place, { fill: C.BROWN, border: C.ORANGE, ink: C.WHITE }, 3);
    // torch brackets
    for (const x of [52, 148]) {
      s.rect(x - 1, 34, 3, 9, C.MGREY);
      s.rect(x - 3, 33, 7, 2, C.LGREY);
    }
  },
  fg(s) {
    s.rect(0, COUNTER_TOP, W, 1, C.PINK);
    s.rect(0, COUNTER_TOP + 1, W, 5, C.ORANGE);
    s.rect(0, 66, W, 34, C.BROWN);
    for (let x = 0; x < W; x += 16) s.rect(x, 66, 1, 34, C.BLACK);
    for (const y of [72, 90]) {
      s.rect(0, y, W, 4, C.MGREY);
      for (let x = 6; x < W; x += 16) s.rect(x, y + 1, 2, 2, C.WHITE);
    }
    s.rect(0, 98, W, 2, C.BLACK);
    // a cheese press, in every sense
    wheel(s, 34, 54, 10, 4, 'cheddar');
    s.rect(23, 48, 22, 2, C.MGREY);
    s.rect(33, 34, 3, 14, C.LGREY);
    s.rect(25, 34, 19, 2, C.LGREY);
    s.rect(23, 33, 3, 4, C.MGREY);
    s.rect(43, 33, 3, 4, C.MGREY);
    // a cage for the cheese that tried to leave
    s.rect(152, 40, 34, 20, C.BLACK);
    for (let x = 154; x < 186; x += 5) s.rect(x, 40, 2, 20, C.MGREY);
    s.rect(152, 40, 34, 2, C.MGREY);
    wedge(s, 160, 50);
  },
  back(s, t) {
    flame(s, 52, 33, t, 0);
    flame(s, 148, 33, t, 1);
  },
  front() {},
};

// ------------------------------------------------------------------ the tower

const STARS = [[8, 6], [30, 14], [44, 4], [60, 10], [150, 6], [170, 16], [186, 8], [120, 4], [78, 14], [12, 40]];

const tower = {
  costume: 'wizard',
  bg(s, theme) {
    bricks(s, { fill: C.BLUE, mortar: C.BLACK, alt: C.PURPLE });
    // a tall window onto the night
    s.ellipse(168, 28, 15, 13, C.BLACK);
    s.rect(153, 28, 30, 30, C.BLACK);
    s.ellipse(168, 28, 13, 11, C.BLACK);
    s.rect(155, 28, 26, 28, C.BLACK);
    s.ellipse(160, 30, 4, 4, C.YELLOW);
    s.ellipse(162, 29, 3, 3, C.BLACK);
    // a bookcase of spellbooks and suspicious bottles
    s.rect(6, 18, 56, 42, C.BROWN);
    const bookColours = [C.RED, C.CYAN, C.LGREEN, C.PURPLE, C.YELLOW, C.PINK];
    for (let shelf = 0; shelf < 3; shelf++) {
      const y = 20 + shelf * 13;
      s.rect(8, y + 10, 52, 2, C.ORANGE);
      if (shelf === 1) {
        for (let i = 0; i < 5; i++) {
          const x = 12 + i * 10;
          s.rect(x + 2, y + 1, 2, 3, C.LGREY);
          s.rect(x, y + 4, 6, 6, bookColours[(i + 2) % bookColours.length]);
          s.rect(x + 1, y + 5, 1, 3, C.WHITE);
        }
      } else {
        for (let i = 0; i < 12; i++) s.rect(9 + i * 4, y + 2 + (i % 3), 3, 8 - (i % 3), bookColours[(i + shelf) % bookColours.length]);
      }
    }
    plaque(s, theme.place, { fill: C.BLACK, border: C.CYAN, ink: C.YELLOW });
  },
  fg(s) {
    s.rect(0, COUNTER_TOP, W, 1, C.CYAN);
    s.rect(0, COUNTER_TOP + 1, W, 4, C.LBLUE);
    s.rect(0, COUNTER_TOP + 5, W, 1, C.BLUE);
    s.rect(0, 66, W, 34, C.BLUE);
    for (let x = 6; x < W; x += 28) {
      s.rect(x + 2, 74, 2, 8, C.YELLOW);
      s.rect(x - 1, 77, 8, 2, C.YELLOW);
      s.rect(x + 12, 86, 4, 1, C.CYAN);
      s.rect(x + 13, 85, 2, 3, C.CYAN);
    }
    s.rect(0, 98, W, 2, C.BLACK);
    // a cauldron
    s.rect(20, 50, 30, 10, C.BLACK);
    s.ellipse(35, 50, 15, 4, C.BLACK);
    s.ellipse(35, 50, 12, 3, C.LGREEN);
    s.rect(22, 58, 4, 3, C.MGREY);
    s.rect(44, 58, 4, 3, C.MGREY);
    // a crystal ball
    s.ellipse(165, 49, 10, 10, C.LBLUE);
    s.ellipse(165, 49, 8, 8, C.CYAN);
    s.rect(160, 44, 3, 3, C.WHITE);
    s.rect(157, 58, 16, 3, C.MGREY);
  },
  back(s, t) {
    STARS.forEach(([x, y], i) => {
      if (Math.floor(t / 400 + i * 1.7) % 3 !== 0) s.rect(x, y, 1, 1, i % 2 ? C.WHITE : C.CYAN);
    });
    for (const [x, y] of [[163, 36], [175, 44], [166, 52]]) if (Math.floor(t / 500 + x) % 3 !== 0) s.rect(x, y, 1, 1, C.WHITE);
  },
  front(s, t) {
    for (let i = 0; i < 3; i++) {
      const phase = ((t / 900 + i / 3) % 1);
      const x = 28 + i * 7 + Math.sin(phase * 6 + i) * 2;
      s.rect(x, 48 - phase * 14, 2, 2, phase < 0.8 ? C.LGREEN : C.WHITE);
    }
    const bob = Math.round(Math.sin(t / 300) * 3);
    wedge(s, 128, 34 + bob);
    const sp = Math.floor(t / 180) % 3;
    s.rect(127 + sp * 5, 33 + bob, 1, 3, C.WHITE);
    s.rect(126 + sp * 5, 34 + bob, 3, 1, C.WHITE);
  },
};

const THEMES = { crypt, dungeon, tower };

/**
 * @param {{id: string, place: string}} theme the theme object from the bonusStart event
 */
export function createBonusScene(theme) {
  const art = THEMES[theme.id] ?? dungeon;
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
    /**
     * @param {{t:number, talking:boolean, mood:string, foeHitAge?:number|null}} state
     */
    draw(screen, x, y, state) {
      if (!layers) build();
      const hitAge = state.foeHitAge ?? null;
      const struck = hitAge !== null && hitAge < 450;
      back.ctx.clearRect(0, 0, W, H);
      art.back(back, state.t);
      drawMonger(back, state.t, { ...state, costume: art.costume, dx: struck ? (Math.floor(hitAge / 55) % 2 ? 3 : -3) : 0 });
      front.ctx.clearRect(0, 0, W, H);
      art.front(front, state.t);
      if (struck) front.textScaled('POW!', 124, 14, Math.floor(hitAge / 90) % 2 ? C.YELLOW : C.WHITE, 2, { shadow: C.RED });
      screen.blit(layers.bg, x, y);
      screen.blit(back.canvas, x, y);
      screen.blit(layers.fg, x, y);
      screen.blit(front.canvas, x, y);
    },
  };
}

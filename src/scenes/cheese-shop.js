// The cheese shop scene: a 200x100 pixel-art tableau drawn with palette rectangles.
// Static layers are rendered once; the cheesemonger is redrawn each frame so he can talk, blink and fret.
import { C } from '../render/palette.js';
import { Screen } from '../render/screen.js';

export const SCENE_W = 200;
export const SCENE_H = 100;

const MOODS = Object.freeze(['calm', 'flustered', 'desperate', 'smug', 'defeated']);

export function offscreen() {
  const canvas = document.createElement('canvas');
  return new Screen(canvas, SCENE_W, SCENE_H);
}

export function wheel(s, cx, cy, rx, h, kind) {
  const looks = {
    emmental: { top: C.YELLOW, side: C.ORANGE, spots: C.ORANGE },
    cheddar: { top: C.YELLOW, side: C.ORANGE, spots: null },
    blue: { top: C.WHITE, side: C.LGREY, spots: C.LBLUE },
    brie: { top: C.WHITE, side: C.PINK, spots: null },
    sage: { top: C.LGREEN, side: C.GREEN, spots: C.YELLOW },
  };
  const look = looks[kind];
  s.ellipse(cx, cy + h, rx, 3, look.side);
  s.rect(cx - rx, cy, rx * 2 + 1, h, look.side);
  s.ellipse(cx, cy, rx, 3, look.top);
  if (look.spots) {
    s.rect(cx - 3, cy - 1, 2, 2, look.spots);
    s.rect(cx + 2, cy, 2, 1, look.spots);
    s.rect(cx - rx + 2, cy + 1, 1, 1, look.spots);
    s.rect(cx + 1, cy - 2, 1, 1, look.spots);
  }
}

function edam(s, cx, cy) {
  s.ellipse(cx, cy, 5, 5, C.RED);
  s.rect(cx - 3, cy - 3, 2, 1, C.PINK);
  s.rect(cx - 4, cy - 2, 1, 1, C.PINK);
}

export function wedge(s, x, y) {
  for (let i = 0; i < 6; i++) s.rect(x, y + i, 14 - i * 2, 1, C.YELLOW);
  s.rect(x, y + 6, 14, 2, C.ORANGE);
  s.rect(x + 3, y + 3, 1, 1, C.ORANGE);
  s.rect(x + 6, y + 5, 2, 1, C.ORANGE);
}

export function shelf(s, x, y, w) {
  s.rect(x, y, w, 3, C.BROWN);
  s.rect(x, y, w, 1, C.ORANGE);
  s.rect(x + 3, y + 3, 2, 3, C.BROWN);
  s.rect(x + w - 5, y + 3, 2, 3, C.BROWN);
}

function drawBackground(s) {
  s.rect(0, 0, SCENE_W, SCENE_H, C.PINK);
  for (let x = 0; x < SCENE_W; x += 12) {
    s.rect(x, 0, 4, 64, C.RED);
    s.rect(x + 4, 0, 1, 64, C.BROWN);
  }

  // Sign
  s.rect(52, 2, 96, 12, C.BLACK);
  s.rect(53, 3, 94, 10, C.RED);
  s.frame(52, 2, 96, 12, C.YELLOW);
  s.textCentered('CHEESE SHOP', 100, 4, C.YELLOW);

  // Clock (permanently wrong)
  s.ellipse(22, 14, 9, 9, C.BROWN);
  s.ellipse(22, 14, 7, 7, C.WHITE);
  s.rect(22, 9, 1, 6, C.BLACK);
  s.rect(22, 14, 4, 1, C.BLACK);
  s.rect(22, 4, 1, 1, C.BLACK);
  s.rect(22, 24, 1, 1, C.BLACK);

  // Chalkboard
  s.rect(137, 17, 58, 20, C.BROWN);
  s.rect(139, 19, 54, 16, C.DGREY);
  s.text('TODAY:', 142, 20, C.WHITE);
  s.text('SORRY', 142, 28, C.YELLOW);

  // Shelves with cheeses
  shelf(s, 6, 52, 58);
  shelf(s, 6, 34, 58);
  shelf(s, 136, 52, 58);
  wheel(s, 18, 28, 8, 4, 'emmental');
  wheel(s, 40, 28, 8, 4, 'cheddar');
  wedge(s, 50, 26);
  wheel(s, 18, 46, 8, 3, 'blue');
  edam(s, 34, 47);
  edam(s, 46, 47);
  wheel(s, 150, 46, 8, 3, 'sage');
  wheel(s, 172, 46, 8, 3, 'brie');
  wedge(s, 180, 44);

  // Hanging price flag
  s.rect(116, 20, 1, 6, C.BLACK);
}

function drawForeground(s) {
  // Counter top (marble)
  s.rect(0, 60, SCENE_W, 1, C.WHITE);
  s.rect(0, 61, SCENE_W, 4, C.LGREY);
  s.rect(0, 65, SCENE_W, 1, C.MGREY);
  // Counter front
  s.rect(0, 66, SCENE_W, 34, C.BROWN);
  for (let x = 4; x < SCENE_W - 8; x += 48) {
    s.rect(x, 71, 40, 24, C.ORANGE);
    s.frame(x, 71, 40, 24, C.BLACK);
    s.rect(x + 3, 74, 34, 1, C.YELLOW);
  }
  s.rect(0, 98, SCENE_W, 2, C.BLACK);

  // Counter props: a big wheel with a cut slice, a glass dome and a till
  wheel(s, 34, 50, 16, 6, 'emmental');
  s.rect(40, 46, 4, 8, C.WHITE);
  s.rect(23, 59, 8, 1, C.MGREY);
  s.ellipse(160, 55, 11, 6, C.LBLUE);
  s.rect(149, 55, 23, 5, C.LBLUE);
  s.ellipse(160, 56, 7, 4, C.YELLOW);
  s.rect(153, 58, 15, 2, C.ORANGE);
  s.rect(159, 46, 3, 2, C.WHITE);
  s.rect(176, 49, 20, 11, C.DGREY);
  s.rect(178, 51, 8, 3, C.YELLOW);
  s.rect(188, 51, 6, 3, C.RED);
  s.frame(176, 49, 20, 11, C.BLACK);
}

/**
 * The cheesemonger. `costume` (vampire | hooded | wizard | vintner | baker) dresses him up as a bonus-duel foe or
 * as the keeper of another shop while the face and moustache stay the same: he is, suspiciously, the same man.
 * `dx` shakes him.
 */
export function drawMonger(s, t, { talking, mood, costume = null, dx = 0 }) {
  const cx = 100 + dx;
  const bob = talking && Math.floor(t / 130) % 2 === 1 ? 1 : 0;
  const mouthOpen = talking && Math.floor(t / 110) % 3 !== 0;
  const blink = Math.floor(t / 90) % 36 === 0 && mood !== 'smug';
  const desperate = mood === 'desperate';
  const flustered = mood === 'flustered' || desperate;
  const R = (x, y, w, h, c) => s.rect(cx + x, y, w, h, c);
  const headY = bob;
  const sleeve = { vampire: C.BLACK, hooded: C.DGREY, vintner: C.GREEN, baker: C.LGREY }[costume] ?? C.BLUE;
  const stripe = { vintner: C.PURPLE, baker: C.LGREY }[costume] ?? C.LBLUE;

  if (costume === 'vampire') {
    R(-31, 44, 62, 18, C.BLACK);
    R(-31, 44, 4, 18, C.RED);
    R(27, 44, 4, 18, C.RED);
  }

  // Torso, apron and arms
  R(-20, 46, 40, 16, C.WHITE);
  for (let x = -20; x < 20; x += 6) R(x, 46, 3, 16, stripe);
  R(-6, 46, 12, 16, C.WHITE);
  R(-22, 47, 7, 15, sleeve);
  R(15, 47, 7, 15, sleeve);
  R(-3, 47 + headY, 6, 3, C.RED);
  R(-1, 48 + headY, 2, 1, C.BLACK);
  if (costume === 'vintner') {
    // a bunch of grapes pinned to the apron
    for (const [gx, gy] of [[-16, 50], [-13, 50], [-18, 53], [-15, 53], [-12, 53], [-14, 56]]) R(gx, gy, 3, 3, C.PURPLE);
    R(-15, 47, 2, 3, C.GREEN);
  } else if (costume === 'baker') {
    for (const [fx, fy] of [[-14, 50], [-8, 56], [8, 52], [13, 58], [-2, 50]]) R(fx, fy, 2, 1, C.WHITE);
  }

  // Hands: resting on the counter, or wringing when desperate
  if (desperate) {
    const wring = Math.floor(t / 140) % 2;
    R(-6, 44 - wring, 5, 4, C.PINK);
    R(1, 44 + wring, 5, 4, C.PINK);
    R(-22, 52, 5, 6, C.BLUE);
    R(17, 52, 5, 6, C.BLUE);
  } else {
    R(-24, 57, 6, 5, C.PINK);
    R(18, 57, 6, 5, C.PINK);
  }

  // Neck, head, ears
  if (costume === 'vampire') {
    R(-18, 30 + headY, 8, 16, C.BLACK);
    R(10, 30 + headY, 8, 16, C.BLACK);
    R(-18, 30 + headY, 2, 12, C.RED);
    R(16, 30 + headY, 2, 12, C.RED);
  } else if (costume === 'hooded') {
    R(-20, 43, 40, 4, C.DGREY);
    R(-15, 20 + headY, 30, 28, C.DGREY);
    R(-11, 15 + headY, 22, 6, C.DGREY);
    R(-15, 20 + headY, 2, 28, C.MGREY);
    R(13, 20 + headY, 2, 28, C.MGREY);
  }
  R(-4, 43 + headY, 8, 4, C.PINK);
  R(-10, 25 + headY, 20, 18, C.PINK);
  R(-12, 30 + headY, 2, 5, C.PINK);
  R(10, 30 + headY, 2, 5, C.PINK);
  R(-11, 26 + headY, 2, 6, C.BROWN);
  R(9, 26 + headY, 2, 6, C.BROWN);
  if (flustered) {
    R(-9, 35 + headY, 3, 2, C.RED);
    R(6, 35 + headY, 3, 2, C.RED);
  }

  // Hat: a straw boater with a stripey band (or the duel costume's headgear)
  if (costume === 'vampire') {
    R(-10, 22 + headY, 20, 5, C.BLACK);
    R(-11, 24 + headY, 2, 8, C.BLACK);
    R(9, 24 + headY, 2, 8, C.BLACK);
    R(-3, 27 + headY, 6, 1, C.BLACK);
    R(-1, 28 + headY, 2, 1, C.BLACK);
    R(-6, 22 + headY, 5, 1, C.MGREY);
  } else if (costume === 'hooded') {
    R(-13, 20 + headY, 26, 6, C.DGREY);
    R(-14, 20 + headY, 2, 24, C.DGREY);
    R(12, 20 + headY, 2, 24, C.DGREY);
  } else if (costume === 'wizard') {
    R(-16, 22 + headY, 32, 3, C.BLUE);
    R(-16, 22 + headY, 32, 1, C.LBLUE);
    for (let i = 0; i < 11; i++) {
      const w = 22 - i * 2 + (i > 7 ? 1 : 0);
      R(-Math.floor(w / 2) + (i > 6 ? i - 6 : 0), 21 - i + headY, w, 1, C.BLUE);
    }
    R(-7, 17 + headY, 2, 2, C.YELLOW);
    R(3, 14 + headY, 2, 2, C.YELLOW);
    R(-2, 19 + headY, 1, 1, C.WHITE);
    R(8, 20 + headY, 1, 1, C.WHITE);
  } else if (costume === 'vintner') {
    // a jaunty beret
    R(-13, 22 + headY, 26, 3, C.RED);
    R(-13, 24 + headY, 26, 1, C.BROWN);
    R(-11, 18 + headY, 24, 5, C.RED);
    R(-7, 16 + headY, 17, 3, C.RED);
    R(-1, 14 + headY, 3, 2, C.RED);
    R(-9, 19 + headY, 3, 1, C.PINK);
  } else if (costume === 'baker') {
    // a tall floury toque
    R(-12, 21 + headY, 24, 4, C.WHITE);
    R(-14, 14 + headY, 28, 7, C.WHITE);
    R(-10, 11 + headY, 20, 4, C.WHITE);
    for (const px of [-8, -2, 4, 10]) R(px, 15 + headY, 1, 6, C.LGREY);
    R(-12, 24 + headY, 24, 1, C.LGREY);
  } else {
    R(-14, 22 + headY, 28, 3, C.YELLOW);
    R(-14, 24 + headY, 28, 1, C.ORANGE);
    R(-9, 12 + headY, 18, 11, C.YELLOW);
    R(-9, 18 + headY, 18, 3, C.RED);
    R(-9, 19 + headY, 18, 1, C.WHITE);
    R(-9, 12 + headY, 18, 1, C.WHITE);
  }

  // Brows and eyes
  const browLift = flustered ? 1 : 0;
  if (desperate) {
    R(-8, 28 + headY, 4, 1, C.BROWN);
    R(-5, 27 + headY, 2, 1, C.BROWN);
    R(4, 28 + headY, 4, 1, C.BROWN);
    R(3, 27 + headY, 2, 1, C.BROWN);
  } else if (mood === 'defeated') {
    R(-8, 27 + headY, 4, 1, C.BROWN);
    R(-8, 28 + headY, 1, 1, C.BROWN);
    R(4, 27 + headY, 4, 1, C.BROWN);
    R(7, 28 + headY, 1, 1, C.BROWN);
  } else {
    R(-8, 28 - browLift + headY, 4, 1, C.BROWN);
    R(4, 28 - browLift + headY, 4, 1, C.BROWN);
  }
  const eyeY = 30 + headY;
  if (blink || mood === 'smug') {
    R(-8, eyeY + 1, 4, 1, C.BLACK);
    R(4, eyeY + 1, 4, 1, C.BLACK);
  } else {
    R(-8, eyeY, 4, 3, C.WHITE);
    R(4, eyeY, 4, 3, C.WHITE);
    const look = Math.floor(t / 900) % 3 - 1; // eyes wander
    const px = desperate ? 0 : look;
    R(-7 + px + (px > 0 ? 0 : 0), eyeY + 1, 1, 1, C.BLACK);
    R(5 + px, eyeY + 1, 1, 1, C.BLACK);
  }

  // Nose, moustache, mouth
  R(-1, 33 + headY, 3, 4, C.RED);
  R(-7, 37 + headY, 14, 2, C.BROWN);
  R(-8, 36 + headY, 2, 1, C.BROWN);
  R(6, 36 + headY, 2, 1, C.BROWN);
  const my = 40 + headY;
  if (mouthOpen) {
    R(-3, my, 6, 3, C.BLACK);
    R(-2, my + 2, 4, 1, C.RED);
  } else if (mood === 'smug') {
    R(-3, my + 1, 6, 1, C.BLACK);
    R(-4, my, 1, 1, C.BLACK);
    R(3, my, 1, 1, C.BLACK);
  } else if (mood === 'defeated' || desperate) {
    R(-3, my + 1, 6, 1, C.BLACK);
    R(-4, my + 2, 1, 1, C.BLACK);
    R(3, my + 2, 1, 1, C.BLACK);
  } else {
    R(-3, my + 1, 6, 1, C.BLACK);
  }
  if (costume === 'vampire') {
    const fy = mouthOpen ? my : my + 1;
    R(-3, fy, 1, 2, C.WHITE);
    R(2, fy, 1, 2, C.WHITE);
  } else if (costume === 'wizard') {
    R(-6, 43 + headY, 12, 3, C.WHITE);
    R(-4, 46, 8, 3, C.WHITE);
    R(-2, 49, 4, 2, C.WHITE);
  } else if (costume === 'baker') {
    // flour on the cheeks
    for (const [fx, fy] of [[-9, 34], [-7, 35], [7, 34], [8, 36]]) R(fx, fy + headY, 1, 1, C.WHITE);
  }

  // Sweat drops and a fly for the truly desperate
  if (desperate) {
    const drop = Math.floor(t / 160) % 6;
    R(12, 24 + drop, 2, 3, C.LBLUE);
    R(-14, 30 + ((drop + 3) % 6), 2, 3, C.LBLUE);
    const fx = cx + Math.round(Math.cos(t / 170) * 28);
    const fy = 18 + Math.round(Math.sin(t / 130) * 8);
    s.rect(fx, fy, 1, 1, C.BLACK);
  }
}

/** Creates the scene. `screen` is only used to size things; drawing happens through draw(). */
export function createCheeseShopScene() {
  let layers = null;
  const build = () => {
    const bg = offscreen();
    drawBackground(bg);
    const fg = offscreen();
    drawForeground(fg);
    layers = { bg: bg.canvas, fg: fg.canvas };
  };
  const mongerLayer = offscreen();

  return {
    width: SCENE_W,
    height: SCENE_H,
    moods: MOODS,
    /**
     * @param {Screen} screen target
     * @param {number} x left edge on the target
     * @param {number} y top edge on the target
     * @param {{t:number, talking:boolean, mood:string}} state
     */
    draw(screen, x, y, state) {
      if (!layers) build();
      mongerLayer.ctx.clearRect(0, 0, SCENE_W, SCENE_H);
      drawMonger(mongerLayer, state.t, state);
      screen.blit(layers.bg, x, y);
      screen.blit(mongerLayer.canvas, x, y);
      screen.blit(layers.fg, x, y);
    },
  };
}

// The duel's own HUD: hearts and the foe's health in the side panel, and the 2x2 answer buttons.
import { C } from '../render/palette.js';
import { ellipsise, makeSprite, wrapText } from '../render/screen.js';
import { LAYOUT } from './layout.js';
import { pad } from './hud.js';

/** The dialogue box is shorter during a duel to leave room for the answer buttons. */
export const DUEL_LAYOUT = Object.freeze({
  dialogue: { x: 4, y: 106, w: 312, h: 46 },
  rows: 4,
  choices: { x: 4, y: 153, w: 154, h: 16, gapX: 4, gapY: 1 },
});

const FOE_COLS = 12;
const HEART_FULL = ['.22.22.', '2a1aaa2', '2aaaaa2', '.2aaa2.', '..2a2..', '...2...'];
const HEART_EMPTY = ['.bb.bb.', 'b.....b', 'b.....b', '.b...b.', '..b.b..', '...b...'];
let sprites = null;

function heartSprites() {
  sprites ??= { full: makeSprite(HEART_FULL), empty: makeSprite(HEART_EMPTY) };
  return sprites;
}

/**
 * @param state the Game snapshot (round, score)
 * @param fight the duel view: { hearts, maxHearts, foeHp, foeMax, number }
 * @param theme { name, foe }
 */
export function drawDuelPanel(screen, state, fight, theme, bestScore, time, { hurtAge = null } = {}) {
  const { x, y, w, h } = LAYOUT.panel;
  screen.box(x, y, w, h, C.BLACK, C.PURPLE);
  const left = x + 6;
  screen.text(`ROUND ${state.round}`, left, y + 5, C.YELLOW);
  screen.text('RIDDLE DUEL', left, y + 14, Math.floor(time / 500) % 2 ? C.PINK : C.WHITE);

  screen.text('HEARTS', left, y + 25, C.CYAN);
  const { full, empty } = heartSprites();
  const flashing = hurtAge !== null && hurtAge < 500 && Math.floor(hurtAge / 80) % 2 === 0;
  const heartsX = left + 56;
  const step = Math.min(8, Math.floor((w - 12 - 56) / Math.max(1, fight.maxHearts)));
  for (let i = 0; i < fight.maxHearts; i++) {
    const lost = i >= fight.hearts;
    if (lost && flashing && i === fight.hearts) screen.rect(heartsX + i * step, y + 26, 7, 6, C.WHITE);
    else screen.blit(lost ? empty : full, heartsX + i * step, y + 26);
  }

  // Foe names wrap onto two lines, since the panel only fits 12 characters across.
  const nameLines = wrapText(theme.foe, FOE_COLS).slice(0, 2);
  nameLines.forEach((line, i) => screen.text(ellipsise(line, FOE_COLS), left, y + 37 + i * 9, C.CYAN));
  const barW = w - 12;
  screen.frame(left, y + 56, barW, 7, C.LBLUE);
  const filled = Math.round(((barW - 2) * fight.foeHp) / Math.max(1, fight.foeMax));
  if (filled > 0) screen.rect(left + 1, y + 57, filled, 5, C.PINK);

  screen.text(`RIDDLE ${fight.number}`, left, y + 67, C.WHITE);
  screen.text(`SCORE ${pad(state.score)}`, left, y + 77, C.LGREEN);
  if (bestScore > 0) screen.text(`BEST ${pad(bestScore)}`, left, y + h - 10, C.MGREY);
}

/** The A-D buttons. Returns hit regions whose `action` is `{ type: 'riddle', index }`. */
export function drawRiddleChoices(screen, choices) {
  const { x, y, w, h, gapX, gapY } = DUEL_LAYOUT.choices;
  const hits = [];
  choices.forEach((choice, i) => {
    const bx = x + (i % 2) * (w + gapX);
    const by = y + Math.floor(i / 2) * (h + gapY);
    screen.rect(bx, by, w, h, C.DGREY);
    screen.frame(bx, by, w, h, C.LBLUE);
    screen.rect(bx + 1, by + 1, 11, h - 2, C.BLUE);
    screen.text('ABCD'[i], bx + 3, by + 4, C.YELLOW);
    screen.text(ellipsise(choice, 17), bx + 15, by + 4, C.WHITE);
    hits.push({ x: bx, y: by, w, h, action: { type: 'riddle', index: i }, key: 'abcd'[i] });
  });
  return hits;
}

// Title screen and game-over screen.
import { C } from '../render/palette.js';
import { pad } from './hud.js';

const RASTER = [C.RED, C.ORANGE, C.YELLOW, C.LGREEN, C.CYAN, C.LBLUE, C.PURPLE, C.LBLUE, C.CYAN, C.LGREEN, C.YELLOW, C.ORANGE];

function rasterBars(screen, y, h, time) {
  for (let i = 0; i < h; i++) {
    const idx = (Math.floor(i / 1) + Math.floor(time / 90)) % RASTER.length;
    screen.rect(0, y + i, 320, 1, RASTER[idx]);
  }
}

/** Draws centred items on one line; items with an action become tap targets. */
function hintRow(screen, y, items, gap = 16) {
  const total = items.reduce((n, it) => n + it.label.length * 8, 0) + gap * (items.length - 1);
  let x = Math.floor((320 - total) / 2);
  const hits = [];
  for (const it of items) {
    const w = it.label.length * 8;
    screen.text(it.label, x, y, it.color ?? C.LBLUE);
    if (it.action) hits.push({ x: x - 2, y: y - 2, w: w + 4, h: 12, action: it.action });
    x += w + gap;
  }
  return hits;
}

export function drawTitle(screen, scene, { time, top, muted, title, tagline, banner = null }) {
  screen.clear(C.BLUE);
  rasterBars(screen, 4, 8, time);
  screen.textScaledCentered(title, 160, 17, C.YELLOW, 2, { shadow: C.BLACK });
  if (banner?.kind === 'scroll') screen.text(banner.text, banner.x, 38, C.YELLOW);
  else if (banner?.kind === 'page') screen.textCentered(banner.text, 160, 38, C.YELLOW);
  else screen.textCentered(tagline, 160, 38, C.LBLUE);
  screen.box(58, 49, 204, 104, C.BLACK, C.LBLUE);
  scene.draw(screen, 60, 51, { t: time, talking: Math.floor(time / 2600) % 3 === 0, mood: 'calm' });
  const blink = Math.floor(time / 500) % 2 === 0;
  screen.textCentered('PRESS ENTER OR TAP TO START', 160, 160, blink ? C.WHITE : C.LBLUE);
  const hits = hintRow(
    screen,
    172,
    [
      { label: 'F1 HOW TO PLAY', action: { type: 'help' } },
      { label: `F2 SOUND:${muted ? 'OFF' : 'ON'}`, action: { type: 'mute' } },
    ],
    24,
  );
  const scoresAction = { type: 'scores' };
  const topItems = [{ label: 'F3 HIGH SCORES', action: scoresAction }];
  if (top) topItems.push({ label: `TOP ${pad(top.score)} ${top.name}`, color: C.LGREEN, action: scoresAction });
  hits.push(...hintRow(screen, 184, topItems));
  rasterBars(screen, 196, 4, time + 300);
  return hits;
}

const REASONS = {
  bluff: 'YOU DID NOT KNOW YOUR CHEESE.',
  bonus: 'THROWN OUT OF THE OTHER SHOP.',
  ejected: 'YOU WERE THROWN OUT OF THE SHOP.',
  caged: 'YOU ARE NOW PART OF THE DISPLAY.',
  maze: 'THROWN OUT OF THE STOCKROOM.',
  walkout: 'YOU WALKED OUT WITHOUT CHEESE.',
  killscreen: 'YOU RAN THE SHOP OUT OF STOCK.',
};

const NAME_ROW = { x: 4, y: 168, w: 312, h: 16 };

/** The "type your name" row shown on the game-over screen when the score made the table. */
function drawNameRow(screen, { text, selected, time }) {
  const { x, y, w, h } = NAME_ROW;
  const hits = [];
  screen.box(x, y, w, h, C.BLACK, C.LGREY);
  const ty = y + 4;
  screen.text('NAME', x + 6, ty, C.CYAN);
  screen.text('>', x + 42, ty, C.YELLOW);
  const tx = x + 54;
  if (selected && text) {
    screen.rect(tx - 1, ty - 1, text.length * 8 + 2, 10, C.WHITE);
    screen.text(text, tx, ty, C.BLACK);
  } else {
    screen.text(text, tx, ty, C.WHITE);
    if (Math.floor(time / 450) % 2 === 0) screen.rect(tx + text.length * 8, ty, 8, 8, C.WHITE);
  }

  const bw = 40;
  const button = (bx, label, action) => {
    screen.rect(bx, y + 2, bw, h - 4, C.DGREY);
    screen.frame(bx, y + 2, bw, h - 4, C.LBLUE);
    screen.text(label, bx + 4, ty, C.WHITE);
    hits.push({ x: bx, y: y + 2, w: bw, h: h - 4, action });
  };
  const saveX = x + w - 4 - bw;
  const skipX = saveX - 4 - bw;
  button(saveX, 'SAVE', { type: 'saveName' });
  button(skipX, 'SKIP', { type: 'skipName' });
  hits.push({ x, y, w: skipX - x, h, action: { type: 'focus' } });
  return hits;
}

/**
 * @param rank 1-based table position this game earned (null when it did not make the top 10)
 * @param nameEntry null, or { text, selected } while the player is typing their name
 */
export function drawGameOver(screen, scene, { time, result, best, rank, nameEntry, muted, subtitle = null }) {
  const killed = result.reason === 'killscreen';
  screen.clear(C.BLUE);
  rasterBars(screen, 4, 6, time);
  screen.textScaledCentered(killed ? 'KILL SCREEN' : 'GAME OVER', 160, 16, Math.floor(time / 400) % 2 ? C.PINK : C.WHITE, 3, { shadow: C.BLACK });
  screen.textCentered(subtitle ?? REASONS[result.reason] ?? 'THE SHOP IS CLOSED.', 160, 46, C.LBLUE);

  screen.box(4, 58, 202, 104, C.BLACK, C.LBLUE);
  scene.draw(screen, 5, 59, { t: time, talking: false, mood: ['bluff', 'bonus', 'maze', 'ejected', 'caged'].includes(result.reason) ? 'smug' : killed ? 'defeated' : 'calm' });

  screen.box(210, 58, 106, 104, C.BLACK, C.LBLUE);
  screen.text('SCORE', 218, 62, C.CYAN);
  screen.text(pad(result.score), 218, 71, C.WHITE);
  screen.text('ROUNDS WON', 218, 79, C.CYAN);
  screen.text(String(result.roundsCleared), 218, 88, C.WHITE);
  screen.text('CHEESES', 218, 96, C.CYAN);
  screen.text(String(result.named), 218, 105, C.WHITE);
  screen.text('BOUGHT', 218, 113, C.CYAN);
  screen.text(String(result.bought ?? 0), 218, 122, C.WHITE);
  if (rank !== null) {
    screen.text(rank === 1 ? 'NEW BEST!' : 'HIGH SCORE!', 218, 134, Math.floor(time / 250) % 2 ? C.YELLOW : C.WHITE);
    screen.text(`RANK #${rank}`, 218, 144, C.LGREEN);
  } else {
    screen.text('BEST', 218, 134, C.CYAN);
    screen.text(pad(best), 218, 143, C.WHITE);
  }

  let hits;
  if (nameEntry) {
    hits = drawNameRow(screen, { ...nameEntry, time });
    screen.textCentered('ENTER = SAVE    ESC = SKIP', 160, 187, C.LBLUE);
  } else {
    const blink = Math.floor(time / 500) % 2 === 0;
    screen.textCentered('PRESS ENTER OR TAP TO PLAY AGAIN', 160, 168, blink ? C.WHITE : C.LBLUE);
    hits = hintRow(screen, 182, [
      { label: 'F3 HIGH SCORES', action: { type: 'scores' } },
      { label: `F2 SOUND:${muted ? 'OFF' : 'ON'}`, action: { type: 'mute' } },
    ]);
  }
  rasterBars(screen, 196, 4, time + 300);
  return hits;
}

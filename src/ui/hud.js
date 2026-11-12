// Side panel (round, progress, score, recent requests), the entry row, hint bar and overlays.
import { C } from '../render/palette.js';
import { ellipsise, wrapText } from '../render/screen.js';
import { LAYOUT } from './layout.js';

const TIER_COLOURS = { 1: C.YELLOW, 2: C.WHITE, 3: C.LGREY };
// The panel is 100px tall: the bottom row (y+h-10) is reserved for BEST and the one above it for the BASKET count.
const PANEL_ROWS = 3;
const LIST_TOP = 52;
const ROW_H = 9;
const BASKET_TAGS = { sold: 'SOLD', bluff: 'OFFER', bonus: 'PRIZE', wine: 'WINE', bread: 'BREAD', stockroom: 'STOCK' };

/** Where the BASKET toggle sits on the TAB list overlay, for taps. */
export const LIST_TOGGLE_HIT = { x: 238, y: 168, w: 74, h: 12 };

export function pad(n, width = 5) {
  return String(n).padStart(width, '0');
}

export function drawPanel(screen, state, bestScore, time) {
  const { x, y, w, h } = LAYOUT.panel;
  screen.box(x, y, w, h, C.BLACK, C.LBLUE);
  const left = x + 6;
  // on an errand the panel tracks that shop's tally instead of the round; on the stockroom trip, the lives
  const errand = state.errand;
  const maze = state.maze;
  const count = errand ? errand.count : state.count;
  const required = errand ? errand.required : state.required;
  screen.text(errand ? ellipsise(errand.label, 12) : maze ? ellipsise(maze.label, 12) : `ROUND ${state.round}`, left, y + 5, C.YELLOW);
  screen.text(maze ? `LIVES ${maze.lives}/${maze.maxLives}` : `NAMED ${count}/${required}`, left, y + 14, maze ? C.PINK : C.WHITE);
  screen.text(`SCORE ${pad(state.score)}`, left, y + 23, C.LGREEN);

  // progress bar
  const barW = w - 12;
  screen.frame(left, y + 33, barW, 6, C.LBLUE);
  const barFill = maze ? maze.crumbs : count;
  const barOf = maze ? maze.crumbsTotal : required;
  const filled = Math.round(((barW - 2) * barFill) / Math.max(1, barOf));
  if (filled > 0) screen.rect(left + 1, y + 34, filled, 4, C.LGREEN);

  screen.text('ASKED FOR', left, y + 42, C.CYAN);
  const list = errand ? errand.requested : state.requested;
  const basket = state.basket ?? [];
  const inBasket = new Set(basket.map((b) => b.id));
  const shown = list.slice(-PANEL_ROWS);
  shown.forEach((r, i) => {
    const prefix = inBasket.has(r.id) ? '+' : ' ';
    const isNewest = i === shown.length - 1 && list.length > 0;
    const colour = isNewest && Math.floor(time / 300) % 2 === 0 && state.justAdded ? C.WHITE : TIER_COLOURS[r.tier] ?? C.WHITE;
    screen.text(ellipsise(`${prefix}${r.name}`, 12), left, y + LIST_TOP + i * ROW_H, colour);
  });
  if (list.length === 0) screen.text('(NONE YET)', left, y + LIST_TOP, C.MGREY);
  const flash = state.justBought && Math.floor(time / 300) % 2 === 0;
  screen.text('BASKET', left, y + h - 20, flash ? C.WHITE : basket.length ? C.ORANGE : C.MGREY);
  screen.text(String(basket.length), left + 56, y + h - 20, basket.length ? C.WHITE : C.MGREY);
  if (bestScore > 0) screen.text(`BEST ${pad(bestScore)}`, left, y + h - 10, C.MGREY);
}

export function drawPopups(screen, popups, time) {
  for (const p of popups) {
    const age = time - p.born;
    const rise = Math.min(14, age / 40);
    const color = Math.floor(age / 120) % 2 === 0 ? C.WHITE : p.color;
    screen.text(p.text, p.x, p.y - rise, color, { shadow: C.BLACK });
  }
}

/**
 * Draws the entry row and returns hit regions for its buttons.
 * @param mode ask | confirm | bluff | continue | gameOver | walk | return | maze | walking | busy
 */
export function drawEntry(screen, { mode, text, time, enabled, cols }) {
  const { x, y, w, h } = LAYOUT.entry;
  const hits = [];
  screen.box(x, y, w, h, C.BLACK, enabled ? C.LGREY : C.DGREY);
  const ty = y + 4;
  const cursorOn = Math.floor(time / 450) % 2 === 0;

  const drawButton = (bx, label, key, action) => {
    const bw = (label.length + 1) * 8 + 8;
    screen.rect(bx, y + 2, bw, h - 4, C.DGREY);
    screen.frame(bx, y + 2, bw, h - 4, C.LBLUE);
    screen.text(label[0], bx + 4, ty, C.YELLOW);
    screen.text(label.slice(1), bx + 12, ty, C.WHITE);
    hits.push({ x: bx, y: y + 2, w: bw, h: h - 4, action, key });
    return bx + bw + 4;
  };

  if (mode === 'busy' || mode === 'walking') {
    screen.text(mode === 'walking' ? 'ENTER = SKIP' : 'ENTER = NEXT', x + 6, ty, Math.floor(time / 400) % 2 ? C.MGREY : C.LGREY);
    hits.push({ x, y, w, h, action: { type: mode === 'walking' ? 'enter' : 'skip' } });
    return hits;
  }
  if (mode === 'continue' || mode === 'gameOver' || mode === 'walk' || mode === 'return' || mode === 'maze') {
    const label = {
      continue: 'PRESS ENTER FOR NEXT ROUND',
      gameOver: 'PRESS ENTER FOR RESULTS',
      walk: 'PRESS ENTER TO FOLLOW HIM',
      return: 'PRESS ENTER TO GO BACK',
      maze: 'PRESS ENTER TO ENTER THE MAZE',
    }[mode];
    screen.textCentered(label, x + w / 2, ty, cursorOn ? C.YELLOW : C.WHITE);
    hits.push({ x, y, w, h, action: { type: 'enter' } });
    return hits;
  }

  const buttonsW = mode === 'bluff' ? 140 : mode === 'confirm' ? 94 : 0;
  const textCols = Math.max(4, Math.floor((w - 12 - buttonsW) / 8) - 2);
  const visible = text.length > textCols ? text.slice(text.length - textCols) : text;
  screen.text('>', x + 6, ty, C.YELLOW);
  if (mode === 'bluff' && text === '') {
    screen.text('REAL OR INVENTED?', x + 18, ty, C.YELLOW);
  } else {
    screen.text(visible, x + 18, ty, C.WHITE);
    if (cursorOn && enabled) screen.rect(x + 18 + visible.length * 8, ty, 8, 8, C.WHITE);
  }
  hits.push({ x, y, w: w - buttonsW, h, action: { type: 'focus' } });

  if (mode === 'confirm') {
    let bx = x + w - buttonsW + 2;
    bx = drawButton(bx, 'YES', 'y', { type: 'confirm', yes: true });
    drawButton(bx, 'NO', 'n', { type: 'confirm', yes: false });
  } else if (mode === 'bluff') {
    let bx = x + w - buttonsW + 2;
    bx = drawButton(bx, 'REAL', 'r', { type: 'bluff', choice: 'real' });
    drawButton(bx, 'INVENTED', 'i', { type: 'bluff', choice: 'invented' });
  }
  return hits;
}

export function drawHints(screen, { muted, quitArmed = false }) {
  const hits = [];
  const y = LAYOUT.hintsY;
  const items = [
    { label: 'F1 HELP', action: { type: 'help' } },
    { label: muted ? 'F2 SOUND:OFF' : 'F2 SOUND:ON', action: { type: 'mute' } },
    { label: 'TAB LIST', action: { type: 'list' } },
    { label: quitArmed ? 'SURE?' : 'QUIT', action: { type: 'quit' }, color: quitArmed ? C.YELLOW : C.LBLUE },
  ];
  let x = 6;
  for (const item of items) {
    const w = item.label.length * 8;
    screen.text(item.label, x, y, item.color ?? C.LBLUE);
    hits.push({ x: x - 2, y: y - 2, w: w + 4, h: 11, action: item.action });
    x += w + 16;
  }
  return hits;
}

function overlayFrame(screen, title) {
  screen.box(8, 8, 304, 184, C.BLACK, C.LBLUE);
  screen.frame(10, 10, 300, 180, C.BLUE);
  screen.textCentered(title, 160, 16, C.YELLOW);
  screen.rect(20, 27, 280, 1, C.LBLUE);
}

export function drawHelp(screen, helpLines, extras = []) {
  overlayFrame(screen, 'HOW TO PLAY');
  let y = 34;
  for (const line of helpLines) {
    const wrapped = wrapText(line, 35);
    wrapped.forEach((l, i) => screen.text(l, 20 + (i ? 16 : 0), y + i * 8, C.WHITE));
    y += wrapped.length * 8 + 3;
  }
  y += 3;
  for (const line of extras) {
    const wrapped = wrapText(line, 36);
    wrapped.forEach((l, i) => screen.text(l, 20, y + i * 8, C.LGREEN));
    y += wrapped.length * 8 + 3;
  }
  screen.textCentered('ANY KEY OR TAP TO RETURN', 160, 180, C.LBLUE);
}

export const LIST_PER_PAGE = 28;
export const BASKET_PER_PAGE = 12;

export function listPageCount(total, view = 'asked') {
  return Math.max(1, Math.ceil(total / (view === 'basket' ? BASKET_PER_PAGE : LIST_PER_PAGE)));
}

/**
 * The TAB overlay. `view` 'asked' lists every product named (paged); 'basket' lists what has actually been bought (also paged).
 * `noun` titles the asked list ('CHEESES' by default, 'WINES' inside the wine merchant's). Returns the hit region of the view toggle.
 */
export function drawList(screen, requested, page, { view = 'asked', basket = [], noun = 'CHEESES' } = {}) {
  const inBasket = new Set(basket.map((b) => b.id));
  const toggle = view === 'basket' ? 'B=NAMES' : 'B=BASKET';
  const drawToggle = () => screen.text(toggle, 306 - toggle.length * 8, 172, C.CYAN);

  if (view === 'basket') {
    overlayFrame(screen, `YOUR BASKET (${basket.length})`);
    if (!basket.length) {
      screen.textCentered('EMPTY. CLEAR A ROUND TO', 160, 82, C.MGREY);
      screen.textCentered('BUY YOUR FIRST CHEESE.', 160, 92, C.MGREY);
    }
    const first = page * BASKET_PER_PAGE;
    basket.slice(first, first + BASKET_PER_PAGE).forEach((b, i) => {
      const line = `${String(first + i + 1).padStart(2, ' ')} ${ellipsise(b.name, 17).padEnd(17, ' ')} R${String(b.round).padStart(2, ' ')} ${BASKET_TAGS[b.how] ?? ''}`;
      screen.text(line, 18, 34 + i * 9, TIER_COLOURS[b.tier] ?? C.WHITE);
    });
    const pages = listPageCount(basket.length, 'basket');
    if (pages > 1) screen.textCentered(`PAGE ${page + 1}/${pages}  (LEFT/RIGHT)`, 160, 143, C.CYAN);
    const errands = ['wine', 'bread'].filter((how) => basket.some((b) => b.how === how)).map((how) => BASKET_TAGS[how]);
    const extra = [errands.length ? `${errands.join('/')}=ERRAND` : '', basket.some((b) => b.how === 'stockroom') ? 'STOCK=STOCKROOM' : ''].filter(Boolean);
    if (extra.length) screen.text(extra.join(' '), 18, 154, C.MGREY);
    screen.text('SOLD=ROUND OFFER=BLUFF PRIZE=DUEL', 18, 163, C.MGREY);
    screen.text('YELLOW=POPULAR', 18, 172, C.MGREY);
    drawToggle();
    screen.textCentered('ANY OTHER KEY OR TAP TO RETURN', 160, 181, C.LBLUE);
    return;
  }

  overlayFrame(screen, `${noun} ASKED FOR (${requested.length})`);
  const start = page * LIST_PER_PAGE;
  const slice = requested.slice(start, start + LIST_PER_PAGE);
  if (!requested.length) screen.textCentered('NOTHING YET. BE BRAVE.', 160, 90, C.MGREY);
  slice.forEach((r, i) => {
    const col = Math.floor(i / 14);
    const row = i % 14;
    const prefix = String(start + i + 1).padStart(2, ' ');
    const colour = TIER_COLOURS[r.tier] ?? C.WHITE;
    screen.text(`${prefix} ${ellipsise(r.name, 15)}${inBasket.has(r.id) ? '+' : ''}`, 18 + col * 148, 34 + row * 9, colour);
  });
  const pages = listPageCount(requested.length);
  if (pages > 1) screen.textCentered(`PAGE ${page + 1}/${pages}  (LEFT/RIGHT)`, 160, 164, C.CYAN);
  screen.text('YELLOW=POPULAR  +=IN BASKET', 18, 172, C.MGREY);
  drawToggle();
  screen.textCentered('ANY OTHER KEY OR TAP TO RETURN', 160, 181, C.LBLUE);
}

const SCORE_COLOURS = [C.YELLOW, C.WHITE, C.CYAN];

/** The top-10 table. `highlight` is the 0-based row to flash (the score just saved). */
export function drawScores(screen, table, { highlight = null, time = 0, rows = 10 } = {}) {
  overlayFrame(screen, 'HIGH SCORES');
  const right = (str, end, y, colour) => screen.text(str, end - String(str).length * 8, y, colour);
  right('#', 36, 32, C.CYAN);
  screen.text('NAME', 44, 32, C.CYAN);
  right('SCORE', 196, 32, C.CYAN);
  right('RND', 236, 32, C.CYAN);
  right('CHEESES', 300, 32, C.CYAN);
  screen.rect(20, 41, 280, 1, C.DGREY);

  for (let i = 0; i < rows; i++) {
    const y = 45 + i * 10;
    const e = table[i];
    const flash = i === highlight && Math.floor(time / 250) % 2 === 0;
    const colour = i === highlight ? (flash ? C.LGREEN : C.WHITE) : (SCORE_COLOURS[i] ?? C.LGREY);
    if (i === highlight) screen.text('>', 10, y, C.LGREEN);
    right(String(i + 1), 36, y, e ? colour : C.DGREY);
    if (!e) {
      screen.text('---', 44, y, C.DGREY);
      continue;
    }
    screen.text(ellipsise(e.name, 10), 44, y, colour);
    right(pad(e.score), 196, y, colour);
    right(String(e.rounds), 236, y, colour);
    right(String(e.named), 300, y, colour);
  }
  if (!table.length) screen.textCentered('NO SCORES YET. BE BRAVE.', 160, 150, C.MGREY);
  screen.textCentered('SAVED IN THIS BROWSER ONLY', 160, 162, C.DGREY);
  screen.textCentered('ANY KEY OR TAP TO RETURN', 160, 177, C.LBLUE);
}

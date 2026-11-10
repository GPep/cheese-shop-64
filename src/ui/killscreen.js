// The kill screen: clear the final round and the game glitches, crashes to a BASIC prompt, then ends.
// Timeline and BASIC text are pure functions (unit-tested); drawKillScreen is the only part that touches a Screen.
import { C } from '../render/palette.js';
import { mulberry32 } from '../core/rng.js';

const COLS = 40;
const ROWS = 25;
const TILE = 8;
const BASIC_X = 8;
const BASIC_Y = 8;
const TYPE_MS = 150;
const GLITCH_TICK_MS = 90;

/** Milliseconds since the kill screen began. */
export const T = Object.freeze({
  grace: 800, // skip input is ignored at first so a held Enter key cannot skip it by accident
  garbage: 2600, // the real screen is falling apart; from here garbage tiles take it over
  crash: 4800, // everything cuts to black
  basic: 5200, // the BASIC prompt appears
});

const ERROR_AT = 2900; // relative to T.basic
export const DONE_AT = T.basic + 4400;

const CUES = [
  { at: T.crash, cue: 'crash' },
  { at: T.basic + ERROR_AT, cue: 'error' },
];

const fill = (template, vars) => String(template).replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? '');

/** The text of the crash message, e.g. "?OUT OF CHEESE ERROR IN 275". */
export function errorText(config, { product, total }) {
  return fill(config.error, { product: product.toUpperCase(), total });
}

/** What the fake C64 prints, in order. `at` is relative to the start of the BASIC screen. */
export function buildScript(config, { title, product, total }) {
  return [
    { row: 1, at: 400, text: `   **** ${title} BASIC V2 ****` },
    { row: 3, at: 800, text: '64K RAM SYSTEM  38911 BASIC BYTES FREE' },
    { row: 5, at: 1300, text: config.ready },
    { row: 6, at: 1900, text: 'RUN', typed: true },
    { row: 8, at: ERROR_AT, text: errorText(config, { product, total }) },
    { row: 9, at: 3300, text: config.ready },
  ];
}

/** Rows of text and the cursor position visible `elapsed` ms after the kill screen began. */
export function basicView(elapsed, script) {
  const rel = elapsed - T.basic;
  const view = { rows: [], cursor: { row: 0, col: 0 }, done: elapsed >= DONE_AT };
  if (rel < 0) return { ...view, cursor: null };
  for (const step of script) {
    if (rel < step.at) break;
    const shown = step.typed ? Math.min(step.text.length, Math.floor((rel - step.at) / TYPE_MS)) : step.text.length;
    view.rows.push({ row: step.row, text: step.text.slice(0, shown) });
    view.cursor = shown < step.text.length ? { row: step.row, col: shown } : { row: step.row + 1, col: 0 };
  }
  return view;
}

/** Sound cues passed between two elapsed times: 'glitch' ticks while it falls apart, 'crash', then 'error'. */
export function cuesCrossed(previous, now) {
  const cues = [];
  if (now > 400 && now < T.crash && Math.floor(previous / GLITCH_TICK_MS) !== Math.floor(now / GLITCH_TICK_MS)) cues.push('glitch');
  for (const c of CUES) if (c.at > previous && c.at <= now) cues.push(c.cue);
  return cues;
}

/** What Enter / a tap should do now: ignore it, jump ahead to the next stage, or move on to the game-over screen. */
export function skipAction(elapsed) {
  if (elapsed < T.grace) return { action: 'ignore' };
  if (elapsed < T.basic) return { action: 'jump', to: T.basic };
  if (elapsed < DONE_AT) return { action: 'jump', to: DONE_AT };
  return { action: 'finish' };
}

const randomColour = (rng, not = -1) => {
  let c = Math.floor(rng() * 16);
  if (c === not) c = (c + 1 + Math.floor(rng() * 14)) % 16;
  return c;
};
const randomChar = (rng) => String.fromCharCode(33 + Math.floor(rng() * 94));

/** Tears, rolls and colour blocks smeared over whatever was already drawn. */
function corruptScene(screen, intensity, seed) {
  const rng = mulberry32(seed);
  const { ctx, canvas } = screen;
  if (intensity > 0.6 && rng() < 0.5) {
    const off = 4 + Math.floor(rng() * 40 * intensity);
    ctx.drawImage(canvas, 0, 0, 320, 200 - off, 0, off, 320, 200 - off);
    screen.rect(0, 0, 320, off, C.BLACK);
  }
  const tears = 2 + Math.floor(intensity * 16);
  for (let i = 0; i < tears; i++) {
    const y = Math.floor(rng() * 200);
    const h = 1 + Math.floor(rng() * (3 + intensity * 14));
    const dx = Math.round((rng() - 0.5) * 2 * (6 + intensity * 60));
    ctx.drawImage(canvas, 0, y, 320, h, dx, y, 320, h);
  }
  const blocks = 1 + Math.floor(intensity * intensity * 70);
  for (let i = 0; i < blocks; i++) {
    const x = Math.floor(rng() * COLS) * TILE;
    const y = Math.floor(rng() * ROWS) * TILE;
    const bg = randomColour(rng);
    screen.rect(x, y, TILE, TILE, bg);
    if (rng() < 0.6) screen.text(randomChar(rng), x, y, randomColour(rng, bg));
  }
}

/** Fills a growing share of the screen with random character cells, in a scattered but fixed order. */
function garbageTiles(screen, ratio, seed) {
  const total = COLS * ROWS;
  const count = Math.min(total, Math.floor(ratio * total));
  const rng = mulberry32(seed);
  for (let k = 0; k < count; k++) {
    const tile = (k * 389) % total; // 389 is coprime with 1000, so this visits every tile exactly once
    const x = (tile % COLS) * TILE;
    const y = Math.floor(tile / COLS) * TILE;
    const bg = rng() < 0.5 ? C.BLACK : randomColour(rng);
    screen.rect(x, y, TILE, TILE, bg);
    screen.text(randomChar(rng), x, y, randomColour(rng, bg));
  }
}

function drawBasic(screen, elapsed, script) {
  screen.clear(C.LBLUE);
  screen.rect(BASIC_X, BASIC_Y, 304, 184, C.BLUE);
  const view = basicView(elapsed, script);
  for (const { row, text } of view.rows) screen.text(text, BASIC_X, BASIC_Y + row * 8, C.LBLUE);
  const blink = Math.floor(elapsed / 500) % 2 === 0;
  if (view.cursor && blink) screen.rect(BASIC_X + view.cursor.col * 8, BASIC_Y + view.cursor.row * 8, 8, 8, C.LBLUE);
  if (view.done) screen.textCentered('PRESS ENTER OR TAP TO CONTINUE', 160, BASIC_Y + 21 * 8, blink ? C.WHITE : C.LBLUE);
}

/**
 * @param drawBase draws the normal play screen; stages 1 and 2 corrupt it
 * @param script result of buildScript()
 */
export function drawKillScreen(screen, elapsed, { drawBase, script }) {
  if (elapsed >= T.basic) return drawBasic(screen, elapsed, script);
  if (elapsed >= T.crash) return screen.clear(C.BLACK);
  drawBase();
  const seed = Math.floor(elapsed / 70) * 7919 + 13;
  if (elapsed < T.garbage) {
    corruptScene(screen, Math.min(1, elapsed / T.garbage) ** 1.5, seed);
  } else {
    corruptScene(screen, 1, seed);
    garbageTiles(screen, (elapsed - T.garbage) / (T.crash - T.garbage), seed + 1);
  }
  return undefined;
}

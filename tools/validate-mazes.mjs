// Validation for stockroom-style maze trips (see data/shops/cheese-shop/maze-*.json): one self-contained JSON file per trip.
// Used by tools/validate-data.mjs.
import { generateMaze, MazeRun, DEFAULT_MAZE, DEFAULT_RUN } from '../src/core/maze.js';
import { mulberry32 } from '../src/core/rng.js';
import { wrapText } from '../src/render/screen.js';

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ASCII_RE = /^[\x20-\x7e]*$/;
const DIALOGUE_COLS = 37;
const DIALOGUE_ROWS = 6;
const CAPTION_COLS = 38;
const SEEDS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89];

// `exact`: an ordered set piece played in full. `min`: a pool the game picks one line from.
export const MAZE_LINE_RULES = {
  send: { vars: [], exact: 4 },
  arrive: { vars: [], min: 3 },
  intro: { vars: [], exact: 3 },
  caught: { vars: ['lives'], min: 6, maxChars: CAPTION_COLS },
  won: { vars: ['item', 'points', 'lives', 'crumbs'], min: 3, mustHave: ['item', 'points'] },
  lose: { vars: ['crumbs', 'points'], min: 3 },
  back: { vars: [], min: 3 },
  welcome: { vars: ['item'], min: 4, mustHave: ['item'] },
};

const THEME_FIELDS = [
  ['name', 40],
  ['place', 22],
  ['door', 14],
  ['label', 12],
];

// [path in the definition, min, max] for the whole-number settings of the maze and the run
const SETTINGS = [
  ['maze', 'cols', 8, 20],
  ['maze', 'rows', 6, 12],
  ['maze', 'gaps', 1, 4],
  ['maze', 'blockers', 0, 4],
  ['maze', 'tunnels', 0, 2],
  ['maze', 'doors', 0, 2],
  ['maze', 'tries', 1, 200],
  ['run', 'lives', 1, 9],
  ['run', 'mice', 0, 8],
  ['run', 'playerMs', 60, 400],
  ['run', 'miceMs', 60, 600],
  ['run', 'graceMs', 0, 3000],
  ['run', 'spawnDistance', 0, 60],
];

const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

/**
 * @param {object} def one parsed maze file
 * @param {{items?: object[], banned?: string[], killRound?: number}} ctx the shop's cheeses, phrases to refuse, final round
 * @returns {{errors:string[], warnings:string[], stats:object}}
 */
export function validateMaze(def, ctx) {
  const errors = [];
  const warnings = [];
  const at = `maze ${def?.id ?? '?'}`;
  const err = (m) => errors.push(`${at}: ${m}`);
  const warn = (m) => warnings.push(`${at}: ${m}`);
  const { items = [], banned = [], killRound } = ctx ?? {};
  const byId = new Map(items.map((i) => [i.id, i]));

  if (!ID_RE.test(def?.id ?? '')) err(`bad id "${def?.id}"`);
  if (!Number.isInteger(def.afterRound) || def.afterRound < 1) err(`afterRound must be a positive whole number (is ${def.afterRound})`);
  else if (killRound !== undefined && def.afterRound >= killRound) err(`afterRound ${def.afterRound} is the final round (side trips never run there)`);

  // ---- theme
  const theme = def.theme ?? {};
  for (const [key, max] of THEME_FIELDS) {
    const v = theme[key];
    if (typeof v !== 'string' || !v.trim()) err(`theme.${key} is missing`);
    else if (v.length > max) err(`theme.${key} is ${v.length} chars (max ${max})`);
    else if (!ASCII_RE.test(v)) err(`theme.${key} must be plain ASCII`);
  }
  for (const key of ['place', 'door', 'label']) {
    if (typeof theme[key] === 'string' && theme[key] !== theme[key].toUpperCase()) err(`theme.${key} must be upper case`);
  }
  if (typeof theme.scene !== 'string' || !theme.scene.trim()) err('theme.scene is missing');

  // ---- maze and run settings
  for (const [group, key, min, max] of SETTINGS) {
    const v = def[group]?.[key];
    if (v === undefined) continue;
    if (!Number.isInteger(v) || v < min || v > max) err(`${group}.${key} must be a whole number from ${min} to ${max} (is ${v})`);
  }
  const mazeOptions = { ...DEFAULT_MAZE, ...(def.maze ?? {}) };
  const runOptions = { ...DEFAULT_RUN, ...(def.run ?? {}) };
  if (runOptions.miceMs < runOptions.playerMs) warn('the mice are faster than the player; the maze may be unwinnable');
  if (!errors.some((e) => /^maze [^:]+: (maze|run)\./.test(e))) {
    let shortest = Infinity;
    let warps = 0;
    for (const seed of SEEDS) {
      const maze = generateMaze(mulberry32(seed), mazeOptions);
      if (!maze.connected) err(`seed ${seed}: some cells cannot be reached from the entrance`);
      const length = maze.routeLength;
      if (maze.pathLength < 0 || length < 0) err(`seed ${seed}: the goal chamber cannot be reached`);
      else shortest = Math.min(shortest, length);
      warps += maze.warps.length;
      const run = new MazeRun(maze, mulberry32(seed), runOptions);
      if (run.spawns.length < runOptions.mice) warn(`seed ${seed}: only room for ${run.spawns.length} of ${runOptions.mice} mice`);
    }
    if (Number.isFinite(shortest) && shortest < 20) warn(`the shortest way to the middle is only ${shortest} steps`);
    if (mazeOptions.tunnels + mazeOptions.doors > 0 && warps === 0) warn('no magic doors were placed in any test maze');
  }

  // ---- the prize cheeses
  const prize = def.prize?.ids;
  const rarest = Math.max(0, ...items.map((i) => i.tier ?? 0));
  if (!Array.isArray(prize) || prize.length < 6) err('prize.ids needs 6+ cheese ids');
  for (const id of prize ?? []) {
    const item = byId.get(id);
    if (!item) err(`prize "${id}" is not a cheese`);
    else if (item.tier !== rarest) err(`prize "${id}" is tier ${item.tier}; prizes must be rare (tier ${rarest}) cheeses`);
  }
  if (new Set(prize ?? []).size !== (prize ?? []).length) err('prize.ids lists a cheese twice');

  // ---- lines
  const lines = def.lines ?? {};
  const names = (prize ?? []).map((id) => byId.get(id)?.name ?? '').sort((a, b) => b.length - a.length);
  const longest = names[0] ?? 'X'.repeat(20);
  const spoken = [];
  for (const [name, rule] of Object.entries(MAZE_LINE_RULES)) {
    const list = lines[name];
    if (!Array.isArray(list)) {
      err(`lines: "${name}" is missing`);
      continue;
    }
    if (rule.exact !== undefined ? list.length !== rule.exact : list.length < rule.min) {
      err(`lines: "${name}" has ${list.length} entries (need ${rule.exact !== undefined ? `exactly ${rule.exact}` : `${rule.min}+`})`);
    }
    for (const text of list) {
      if (typeof text !== 'string' || !text.trim()) {
        err(`lines: "${name}" has an empty entry`);
        continue;
      }
      spoken.push([`lines ${name}`, text]);
      if (!ASCII_RE.test(text)) err(`lines: "${name}" entry must be plain ASCII: "${text.slice(0, 40)}..."`);
      if (rule.maxChars && text.length > rule.maxChars) err(`lines: "${name}" entry is ${text.length} chars (max ${rule.maxChars}): "${text}"`);
      for (const p of placeholders(text)) if (!rule.vars.includes(p)) err(`lines: "${name}" uses unknown placeholder {${p}}`);
      for (const need of rule.mustHave ?? []) if (!placeholders(text).includes(need)) err(`lines: "${name}" entry lacks {${need}}: "${text}"`);
      const worst = text.replace(/\{item\}/g, longest).replace(/\{points\}/g, '99999').replace(/\{(lives|crumbs)\}/g, '999');
      const rows = wrapText(worst, DIALOGUE_COLS).length;
      if (name !== 'caught' && rows > DIALOGUE_ROWS) err(`lines: "${name}" entry needs ${rows} rows (the box holds ${DIALOGUE_ROWS}): "${text.slice(0, 40)}..."`);
    }
    if (new Set(list).size !== list.length) err(`lines: "${name}" contains duplicates`);
  }

  // ---- recognisably borrowed phrases anywhere in player-facing text
  for (const [where, text] of spoken) {
    const lower = String(text ?? '').toLowerCase();
    for (const phrase of banned) {
      const re = new RegExp(`(^|[^a-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`);
      if (re.test(lower)) err(`${where}: contains banned phrase "${phrase}"`);
    }
  }

  return {
    errors,
    warnings,
    stats: { cols: mazeOptions.cols, rows: mazeOptions.rows, mice: runOptions.mice, lives: runOptions.lives, prizes: (prize ?? []).length },
  };
}

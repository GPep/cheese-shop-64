// Pet-hate validation shared by the cheese shop (shop.json) and the errands (errand-*.json): a forbidden word, a
// scripted warning the first time, a scripted ending the second. Scripts are spoken in the normal dialogue box, so
// each entry must fit on one page.
import { BOARD_MAX_NAME, BOARD_MAX_ROWS } from '../src/core/board.js';
import { normalise } from '../src/core/text.js';
import { toDrawable } from '../src/render/font.js';
import { wrapText } from '../src/render/screen.js';
import { VIGNETTE_IDS } from '../src/scenes/vignettes.js';

export const PET_HATE_ENDINGS = ['ejected', 'caged'];
const PET_HATE_MOODS = ['calm', 'flustered', 'desperate', 'smug', 'defeated'];
const PET_HATE_SPEAKERS = ['monger', 'narrator', 'other'];
const PET_HATE_ROWS = 6;
const BOARD_MAX_TITLE = 16;
const ASCII_RE = /^[\x20-\x7e]*$/;
const DIALOGUE_COLS = 37;
const LEVELS = [1, 2, 3, 4];

/** What the keeper must never say on the first offence: a hint of what the second one costs. */
export const WARN_THREAT_RE = /\b(again|second time|next time|last warning|final warning|warned|warning|thrown out|throw you|kicked|barred|banned|consequences?)\b/i;
/** What the keeper must never say once it is over: a callback to a warning the player never heard. */
export const OUT_CALLBACK_RE = /\b(i (did )?warn(ed)?|i told you|i did say|i did tell|as i (said|warned|told)|you were warned|you were told)\b/i;

const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

/** Every line a group can speak, whether it is a flat list or one list per tier. */
export function groupTexts(value) {
  if (Array.isArray(value)) return value.filter((t) => typeof t === 'string');
  if (value && typeof value === 'object') return LEVELS.flatMap((tier) => (Array.isArray(value[tier]) ? value[tier].filter((t) => typeof t === 'string') : []));
  return [];
}

/**
 * @param {object} opts
 * @param {object[]} opts.hates the pet hates to check
 * @param {string} opts.scope how messages name them ("shop.json: petHates", "petHates")
 * @param {object} opts.lines the line groups the scripts refer to
 * @param {import('../src/core/matcher.js').Matcher} opts.matcher the catalogue the words must not collide with
 * @param {object[]} opts.items the catalogue a board is drawn from
 * @param {(message:string)=>void} opts.err
 * @param {Set<string>} opts.ids hate ids already taken anywhere in the game (the strikes are kept by id); added to
 * @param {boolean} [opts.noCategories] a hate word may not be a family word such as "bread"
 * @param {(word:string)=>boolean} [opts.foreignHate] true for a word another part of the game already forbids
 * @param {(where:string, text:string)=>void} [opts.collect] receives every scripted line, for the banned-phrase scan
 */
export function validatePetHates({ hates, scope, lines, matcher, items, err, ids = new Set(), noCategories = false, collect = null, foreignHate = null }) {
  if (!Array.isArray(hates)) {
    err(`${scope} must be a list`);
    return;
  }
  const seenWords = new Map();
  for (const [index, hate] of hates.entries()) {
    const label = `${scope}[${index}]`;
    if (!hate || typeof hate !== 'object') {
      err(`${label} must be an object`);
      continue;
    }
    const { id, words, subtitle, ending, mood, warn, out } = hate;
    if (typeof id !== 'string' || !id.trim()) err(`${label}.id is missing`);
    else if (ids.has(id)) err(`${label}.id "${id}" is used twice`);
    else ids.add(id);
    const name = `${scope} "${id}"`;

    if (!Array.isArray(words) || words.length === 0 || words.some((w) => typeof w !== 'string' || !normalise(w))) {
      err(`${name}.words must be a non-empty list of words`);
    } else {
      for (const word of words) {
        const hit = matcher.findExact(word);
        if (hit) err(`${name} word "${word}" is also the name/alias of item ${hit.id}`);
        if (noCategories && matcher.isCategory(word)) err(`${name} word "${word}" is also a category word`);
        if (foreignHate?.(word)) err(`${name} word "${word}" is also a forbidden word elsewhere in the game`);
        const key = normalise(word);
        if (seenWords.has(key) && seenWords.get(key) !== id) err(`${name} word "${word}" is also a word of "${seenWords.get(key)}"`);
        seenWords.set(key, id);
      }
    }
    if (typeof subtitle !== 'string' || !subtitle.trim()) err(`${name}.subtitle is missing`);
    else {
      if (subtitle.length > 40) err(`${name}.subtitle is ${subtitle.length} chars (max 40)`);
      if (toDrawable(subtitle) !== subtitle) err(`${name}.subtitle has characters the font cannot draw: "${subtitle}"`);
    }
    if (!PET_HATE_ENDINGS.includes(ending)) err(`${name}.ending must be one of ${PET_HATE_ENDINGS.join(', ')}`);
    if (mood !== undefined && !PET_HATE_MOODS.includes(mood)) err(`${name}.mood must be one of ${PET_HATE_MOODS.join(', ')}`);
    if (hate.board !== undefined) validateBoard({ board: hate.board, name, items, err });

    for (const [scriptName, script] of [['warn', warn], ['out', out]]) {
      if (!Array.isArray(script) || script.length === 0) {
        err(`${name}.${scriptName} must be a non-empty list of steps`);
        continue;
      }
      for (const step of script) validateStep({ step, label: `${name}.${scriptName}`, lines, err, collect, threat: scriptName === 'warn' ? WARN_THREAT_RE : OUT_CALLBACK_RE });
    }
  }
}

function validateBoard({ board, name, items, err }) {
  if (!board || typeof board !== 'object' || Array.isArray(board)) {
    err(`${name}.board must be an object`);
    return;
  }
  const { title, ids, count } = board;
  if (typeof title !== 'string' || !title.trim() || title.length > BOARD_MAX_TITLE || toDrawable(title) !== title) {
    err(`${name}.board.title must be drawable text of up to ${BOARD_MAX_TITLE} characters`);
  }
  if (!Number.isInteger(count) || count < 1 || count > BOARD_MAX_ROWS) err(`${name}.board.count must be a whole number from 1 to ${BOARD_MAX_ROWS}`);
  if (!Array.isArray(ids) || ids.length === 0) {
    err(`${name}.board.ids must be a non-empty list of item ids`);
    return;
  }
  if (new Set(ids).size !== ids.length) err(`${name}.board.ids contains duplicates`);
  const byId = new Map(items.map((i) => [i.id, i]));
  let fitting = 0;
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) {
      err(`${name}.board.ids "${id}" is not in the catalogue`);
      continue;
    }
    if (item.tier !== 3) err(`${name}.board.ids "${id}" is not a rare (tier 3) item`);
    if ([...item.name].length > BOARD_MAX_NAME) err(`${name}.board.ids "${id}" is too long for the board (${[...item.name].length} chars, max ${BOARD_MAX_NAME})`);
    else fitting += 1;
  }
  if (Number.isInteger(count) && fitting < count + 4) err(`${name}.board needs ${count + 4}+ fitting items so it still fills late in a game (has ${fitting})`);
}

function validateStep({ step, label, lines, err, collect, threat }) {
  if (!step || typeof step.lines !== 'string') {
    err(`${label} has a step without a "lines" group name`);
    return;
  }
  const who = step.who ?? 'monger';
  if (!PET_HATE_SPEAKERS.includes(who)) err(`${label} step "${step.lines}" has an unknown speaker "${who}"`);
  if (who === 'other' && (typeof step.title !== 'string' || !step.title.trim() || step.title.length > 20 || toDrawable(step.title) !== step.title)) {
    err(`${label} step "${step.lines}" needs a drawable title of up to 20 characters for the other speaker`);
  }
  const pick = step.pick ?? 'all';
  if (!['all', 'one'].includes(pick)) err(`${label} step "${step.lines}" has an unknown pick "${pick}"`);
  if (step.scene !== undefined && !VIGNETTE_IDS.includes(step.scene)) err(`${label} step "${step.lines}" names an unknown scene "${step.scene}"`);

  const value = lines[step.lines];
  const key = step.lines;
  const checkList = (list, name, min, allowInput) => {
    if (!Array.isArray(list)) {
      err(`${name} is missing`);
      return [];
    }
    if (list.length < min) err(`${name} has ${list.length} entries (need ${min}+)`);
    for (const text of list) {
      if (typeof text !== 'string' || !text.trim()) {
        err(`${name} has an empty entry`);
        continue;
      }
      collect?.(name, text);
      if (!ASCII_RE.test(text)) err(`${name} entry must be plain ASCII: "${text.slice(0, 40)}..."`);
      for (const p of placeholders(text)) if (!(allowInput && p === 'input')) err(`${name} uses unknown placeholder {${p}}`);
      const rows = wrapText(text.replace(/\{input\}/g, 'X'.repeat(24)), DIALOGUE_COLS).length;
      if (rows > PET_HATE_ROWS) err(`${name} entry needs ${rows} rows (the box holds ${PET_HATE_ROWS}): "${text.slice(0, 40)}..."`);
      if (threat.test(text)) err(`${name} entry gives away or recalls a warning (${threat.exec(text)[0]}): "${text.slice(0, 50)}..."`);
    }
    return list;
  };

  if (Array.isArray(value)) {
    const list = checkList(value, `lines: ${key}`, pick === 'one' ? 3 : 1, pick === 'one');
    if (new Set(list).size !== list.length) err(`lines: "${key}" contains duplicates`);
  } else if (value && typeof value === 'object') {
    const everything = [];
    for (const tier of LEVELS) {
      everything.push(...checkList(value[tier], `lines: ${key}.${tier}`, pick === 'one' ? 3 : 2, pick === 'one'));
    }
    if (new Set(everything).size !== everything.length) err(`lines: "${key}" contains duplicates`);
  } else {
    err(`${label} refers to lines "${key}", which does not exist`);
  }
}

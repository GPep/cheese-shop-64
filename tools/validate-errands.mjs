// Validation for errand shops (the wine merchant, the bakery...): one self-contained JSON file per errand.
// Used by tools/validate-data.mjs and, for a single file while it is being written, by tools/check-errand.mjs.
import { Matcher } from '../src/core/matcher.js';
import { normalise } from '../src/core/text.js';
import { wrapText } from '../src/render/screen.js';
import { validatePetHates } from './validate-pethates.mjs';

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ASCII_RE = /^[\x20-\x7e]*$/;
const LEVELS = [1, 2, 3, 4];
const DIALOGUE_COLS = 37;
const DIALOGUE_ROWS = 6;

export const ERRAND_MIN_ITEMS = 60;
export const ERRAND_MIN_TIER1 = 12;
export const ERRAND_MIN_EXCUSES = 32;
export const ERRAND_MIN_ITEM_SPECIFIC = 8;

// `exact`: an ordered set piece played in full. `min`: a pool the game picks one line from.
export const ERRAND_LINE_RULES = {
  send: { vars: [], exact: 4 },
  arrive: { vars: [], min: 3 },
  intro: { vars: [], exact: 3 },
  ask: { vars: [], min: 6, maxChars: 56 },
  unknown: { vars: ['input'], min: 6 },
  category: { vars: ['input', 'examples'], min: 6, mustHave: ['examples'] },
  wrongProduct: { vars: ['input'], min: 6 },
  repeat: { vars: ['item'], min: 6, mustHave: ['item'] },
  confirm: { vars: ['input', 'suggestion'], min: 6, mustHave: ['suggestion'] },
  confirmNo: { vars: [], min: 4 },
  won: { vars: ['item', 'points'], min: 3 },
  back: { vars: [], min: 3 },
  welcome: { vars: ['item'], min: 4, mustHave: ['item'] },
};
export const ERRAND_SOLD_MIN = 4;
// A rant is a harmless set piece: it must never sound like a warning or a threat of ejection.
const RANT_FORBIDDEN_RE = /\b(thrown out|throw you|kicked|barred|banned|ejected|caged|consequences?|warn(ed|ing)?|last chance|strike)\b/i;
// The keeper's last word when a pet hate ends the game here (required only by an errand that has pet hates).
export const ERRAND_CLOSER_RULE = { vars: ['score', 'rounds'], min: 3 };

const THEME_FIELDS = [
  ['name', 40],
  ['place', 22],
  ['door', 14],
  ['keeper', 18],
  ['label', 12],
];

const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const words = (text) => new Set(normalise(text).split(' ').filter((w) => w.length > 3));

function jaccard(a, b) {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared / (a.size + b.size - shared || 1);
}

/**
 * @param {object} def one parsed errand file
 * @param {{cheeseIds: Set<string>, cheeseMatcher: Matcher, mainExcuses?: object[], banned?: string[], killRound?: number, petHateIds?: Set<string>}} ctx
 *   `petHateIds`: the pet-hate ids already taken elsewhere in the game (the strikes are kept by id); this errand's are added
 * @returns {{errors:string[], warnings:string[], stats:object}}
 */
export function validateErrand(def, ctx) {
  const errors = [];
  const warnings = [];
  const at = `errand ${def?.id ?? '?'}`;
  const err = (m) => errors.push(`${at}: ${m}`);
  const warn = (m) => warnings.push(`${at}: ${m}`);
  const { cheeseIds = new Set(), cheeseMatcher = null, mainExcuses = [], banned = [], killRound, petHateIds = new Set() } = ctx ?? {};

  if (!ID_RE.test(def?.id ?? '')) err(`bad id "${def?.id}"`);
  if (!Number.isInteger(def.afterRound) || def.afterRound < 1) err(`afterRound must be a positive whole number (is ${def.afterRound})`);
  else if (killRound !== undefined && def.afterRound >= killRound) err(`afterRound ${def.afterRound} is the final round (errands never run there)`);
  if (def.required !== undefined && (!Number.isInteger(def.required) || def.required < 2 || def.required > 10)) err('required must be a whole number from 2 to 10');
  const required = def.required ?? 5;

  // ---- theme
  const theme = def.theme ?? {};
  for (const [key, max] of THEME_FIELDS) {
    const v = theme[key];
    if (typeof v !== 'string' || !v.trim()) err(`theme.${key} is missing`);
    else if (v.length > max) err(`theme.${key} is ${v.length} chars (max ${max})`);
    else if (!ASCII_RE.test(v)) err(`theme.${key} must be plain ASCII`);
  }
  for (const key of ['place', 'door', 'keeper', 'label']) {
    if (typeof theme[key] === 'string' && theme[key] !== theme[key].toUpperCase()) err(`theme.${key} must be upper case`);
  }
  for (const key of ['singular', 'plural']) {
    if (typeof theme.noun?.[key] !== 'string' || !theme.noun[key].trim()) err(`theme.noun.${key} is missing`);
  }
  if (typeof theme.scene !== 'string' || !theme.scene.trim()) err('theme.scene is missing');
  if (!Array.isArray(def.sources) || def.sources.length < 3 || !def.sources.every((s) => /^https:\/\//.test(s))) err('needs 3+ https source URLs');

  // ---- items
  const items = Array.isArray(def.items) ? def.items : [];
  const categories = Array.isArray(def.categories) ? def.categories : [];
  if (categories.length < 5) err(`only ${categories.length} categories (need 5+)`);
  const matcher = new Matcher(items, categories, [], Array.isArray(def.rants) ? def.rants : []);
  const itemIds = new Set();
  const tierCounts = { 1: 0, 2: 0, 3: 0 };
  for (const item of items) {
    if (!ID_RE.test(item.id ?? '')) err(`items: bad id "${item.id}"`);
    if (itemIds.has(item.id)) err(`items: duplicate id "${item.id}"`);
    if (cheeseIds.has(item.id)) err(`items: id "${item.id}" is also a cheese id`);
    itemIds.add(item.id);
    if (!item.name || typeof item.name !== 'string') err(`items: ${item.id} has no name`);
    else if (item.name.length > 26) err(`items: ${item.id} name is ${item.name.length} chars (max 26)`);
    if (![1, 2, 3].includes(item.tier)) err(`items: ${item.id} has invalid tier ${item.tier}`);
    else tierCounts[item.tier] += 1;
    if (item.aliases !== undefined && !Array.isArray(item.aliases)) err(`items: ${item.id} aliases is not an array`);
    if (!item.country) warn(`items: ${item.id} has no country`);
    if (cheeseMatcher) {
      for (const label of [item.name, ...(item.aliases ?? [])]) {
        const hit = cheeseMatcher.findExact(label);
        if (hit) err(`items: "${label}" (${item.id}) is also the name/alias of cheese ${hit.id}`);
        if (cheeseMatcher.isCategory(label) || cheeseMatcher.isPetHate(label)) err(`items: "${label}" (${item.id}) is a cheese category or forbidden word`);
      }
    }
  }
  for (const c of matcher.collisions) err(`items: alias collision "${c.key}" between ${c.a} and ${c.b}`);
  for (const category of categories) {
    const hit = matcher.findExact(category);
    if (hit) err(`categories: "${category}" is also the name/alias of item ${hit.id}`);
  }
  if (items.length < ERRAND_MIN_ITEMS) err(`only ${items.length} items (need ${ERRAND_MIN_ITEMS}+)`);
  if (tierCounts[1] < ERRAND_MIN_TIER1) err(`only ${tierCounts[1]} tier-1 items (need ${ERRAND_MIN_TIER1}+)`);
  if (tierCounts[3] < 10) warn(`only ${tierCounts[3]} tier-3 items`);

  // ---- examples (what the keeper suggests when the player names only a family word such as "bread")
  const examples = Array.isArray(def.examples) ? def.examples : [];
  if (examples.length < 3) err(`examples: need 3+ item ids (has ${examples.length})`);
  for (const id of examples) if (!itemIds.has(id)) err(`examples: "${id}" is not an item id`);
  if (new Set(examples).size !== examples.length) err('examples: contains duplicates');

  // ---- excuses (never share an id, premise or wording with the cheese shop's own bank)
  const excuses = Array.isArray(def.excuses) ? def.excuses : [];
  const ids = new Set(mainExcuses.map((e) => e.id));
  const premises = new Set(mainExcuses.map((e) => e.premise));
  const texts = new Set(mainExcuses.map((e) => normalise(e.text)));
  const own = { ids: new Set(), premises: new Set(), texts: new Set() };
  const perLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let itemSpecific = 0;
  for (const e of excuses) {
    if (own.ids.has(e.id) || ids.has(e.id)) err(`excuses: duplicate id ${e.id}`);
    own.ids.add(e.id);
    if (!e.premise || !ID_RE.test(e.premise)) err(`excuses: ${e.id} has bad premise "${e.premise}"`);
    else if (own.premises.has(e.premise) || premises.has(e.premise)) err(`excuses: premise "${e.premise}" is used twice (${e.id})`);
    own.premises.add(e.premise);
    if (!LEVELS.includes(e.level)) err(`excuses: ${e.id} has invalid level ${e.level}`);
    else perLevel[e.level] += 1;
    if (typeof e.text !== 'string' || !e.text.trim()) {
      err(`excuses: ${e.id} has no text`);
      continue;
    }
    if (e.text.length > 170) err(`excuses: ${e.id} is ${e.text.length} chars (max 170)`);
    if (e.text.length < 40) err(`excuses: ${e.id} is only ${e.text.length} chars (min 40)`);
    if (!ASCII_RE.test(e.text)) err(`excuses: ${e.id} must be plain ASCII`);
    for (const p of placeholders(e.text)) if (p !== 'item') err(`excuses: ${e.id} uses unknown placeholder {${p}}`);
    const key = normalise(e.text);
    if (own.texts.has(key) || texts.has(key)) err(`excuses: ${e.id} repeats another excuse's wording`);
    own.texts.add(key);
    if (e.itemIds !== undefined) {
      itemSpecific += 1;
      if (!Array.isArray(e.itemIds) || e.itemIds.length === 0) err(`excuses: ${e.id} has an empty itemIds`);
      for (const id of e.itemIds ?? []) if (!itemIds.has(id)) err(`excuses: ${e.id} refers to unknown item "${id}"`);
    }
  }
  if (excuses.length < ERRAND_MIN_EXCUSES) err(`only ${excuses.length} excuses (need ${ERRAND_MIN_EXCUSES}+)`);
  if (itemSpecific < ERRAND_MIN_ITEM_SPECIFIC) err(`only ${itemSpecific} item-specific excuses (need ${ERRAND_MIN_ITEM_SPECIFIC}+)`);
  for (const level of LEVELS) if (perLevel[level] < 3) err(`only ${perLevel[level]} excuses at level ${level} (need 3+)`);
  const sets = excuses.filter((e) => typeof e.text === 'string').map((e) => ({ id: e.id, set: words(e.text) }));
  for (let i = 0; i < sets.length; i += 1) {
    for (let j = i + 1; j < sets.length; j += 1) {
      if (jaccard(sets[i].set, sets[j].set) >= 0.6) warn(`excuses: ${sets[i].id} and ${sets[j].id} read very similarly`);
    }
  }

  // ---- lines
  const lines = def.lines ?? {};
  const longestItem = items.reduce((a, i) => (String(i.name ?? '').length > a.length ? String(i.name) : a), '');
  const longest3 = items.map((i) => String(i.name ?? '')).sort((a, b) => b.length - a.length).slice(0, 3);
  const spoken = [];
  const checkList = (name, list, rule) => {
    if (!Array.isArray(list)) {
      err(`lines: "${name}" is missing`);
      return;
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
      const worst = text
        .replace(/\{input\}/g, 'X'.repeat(24))
        .replace(/\{(item|suggestion)\}/g, longestItem)
        .replace(/\{examples\}/g, () => longest3.join(', ').replace(/, ([^,]*)$/, ' or $1'))
        .replace(/\{points\}/g, '99999')
        .replace(/\{(score|rounds)\}/g, '99999');
      const rows = wrapText(worst, DIALOGUE_COLS).length;
      if (rows > DIALOGUE_ROWS) err(`lines: "${name}" entry needs ${rows} rows (the box holds ${DIALOGUE_ROWS}): "${text.slice(0, 40)}..."`);
    }
    if (new Set(list).size !== list.length) err(`lines: "${name}" contains duplicates`);
  };
  for (const [key, rule] of Object.entries(ERRAND_LINE_RULES)) checkList(key, lines[key], rule);
  for (const tier of ['1', '2', '3']) {
    checkList(`sold.${tier}`, lines.sold?.[tier], { vars: ['item'], min: ERRAND_SOLD_MIN });
  }
  for (const text of lines.confirm ?? []) {
    if (!/\b(y|yes)\b/i.test(text) || !/\b(n|no)\b/i.test(text)) warn(`lines: confirm should ask for Y or N: "${text}"`);
  }

  // ---- pet hates (optional: forbidden words with a scripted warning, then a scripted ending, as in the cheese shop)
  const petHateCount = Array.isArray(def.petHates) ? def.petHates.length : 0;
  if (def.petHates !== undefined) {
    validatePetHates({
      hates: def.petHates,
      scope: 'petHates',
      lines,
      matcher,
      items,
      err,
      ids: petHateIds,
      noCategories: true,
      collect: (where, text) => spoken.push([where, text]),
      foreignHate: (word) => cheeseMatcher?.isPetHate(word) ?? false,
    });
    if (petHateCount > 0) checkList('gameOver', lines.gameOver, ERRAND_CLOSER_RULE);
  }

  // ---- rants (optional: a family word such as "red wine" gets the keeper's own set piece, then a fresh short line each time)
  const rants = Array.isArray(def.rants) ? def.rants : [];
  if (def.rants !== undefined && !Array.isArray(def.rants)) err('rants must be an array');
  const rantIds = new Set();
  const rantWords = new Map();
  for (const rant of rants) {
    const label = `rants: ${rant?.id}`;
    if (!ID_RE.test(rant?.id ?? '')) err(`rants: bad id "${rant?.id}"`);
    if (rantIds.has(rant?.id)) err(`rants: duplicate id "${rant?.id}"`);
    rantIds.add(rant?.id);
    if (!Array.isArray(rant?.words) || rant.words.length < 3) err(`${label} needs 3+ words`);
    for (const word of rant?.words ?? []) {
      if (typeof word !== 'string' || !word.trim()) {
        err(`${label} has an empty word`);
        continue;
      }
      const hit = matcher.findExact(word);
      if (hit) err(`${label}: word "${word}" is also the name/alias of item ${hit.id}`);
      if (cheeseMatcher && (cheeseMatcher.findExact(word) || cheeseMatcher.isPetHate(word))) err(`${label}: word "${word}" is a cheese or a cheese pet hate`);
      const key = normalise(word);
      if (rantWords.has(key) && rantWords.get(key) !== rant.id) err(`${label}: word "${word}" is also a word of rant ${rantWords.get(key)}`);
      rantWords.set(key, rant.id);
      if (categories.some((c) => normalise(c) === key)) err(`${label}: word "${word}" is also a plain category`);
    }
    for (const [field, min] of [['lines', 5], ['again', 4]]) {
      const group = rant?.[field];
      if (typeof group !== 'string' || !group) {
        err(`${label} has no "${field}" group name`);
        continue;
      }
      checkList(group, lines[group], { vars: ['input'], min });
      for (const text of Array.isArray(lines[group]) ? lines[group] : []) {
        if (RANT_FORBIDDEN_RE.test(String(text))) err(`lines: "${group}" must not mention warnings or ejection: "${String(text).slice(0, 40)}..."`);
      }
    }
  }

  // ---- recognisably borrowed phrases anywhere in player-facing text
  const allText = [...excuses.map((e) => [`excuse ${e.id}`, e.text]), ...spoken];
  for (const [where, text] of allText) {
    const lower = String(text ?? '').toLowerCase();
    for (const phrase of banned) {
      const re = new RegExp(`(^|[^a-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`);
      if (re.test(lower)) err(`${where}: contains banned phrase "${phrase}"`);
    }
  }

  return {
    errors,
    warnings,
    stats: { required, items: items.length, tierCounts, categories: categories.length, excuses: excuses.length, perLevel, itemSpecific, petHates: petHateCount, rants: rants.length },
  };
}

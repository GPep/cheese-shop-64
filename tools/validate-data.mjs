// Data validator for shop folders. Run `npm run validate`; test/data.test.js imports validateBundle() too.
import { pathToFileURL } from 'node:url';
import { loadShop, loadShopIndex } from '../src/data/loader.js';
import { Matcher } from '../src/core/matcher.js';
import { normalise, squash } from '../src/core/text.js';
import { buildScript } from '../src/ui/killscreen.js';
import { toDrawable } from '../src/render/font.js';
import { nodeReader, shopsDir } from './node-reader.mjs';

export const BANNED_PHRASES = [
  'venezuelan', 'beaver', 'ex-lax', 'exlax', 'norwegian blue', 'dead parrot', 'nudge', 'spanish inquisition', 'spam',
  'lumberjack', 'silly walk', 'holy grail', 'mousebender', 'ministry of', 'not much of a cheese shop', 'a bit runny',
  'sat on it', 'bleeding demised', 'pining for', 'fjords', 'knights who say',
];

// Per-shop content expectations (ids that other data files rely on). New shops can add an entry.
export const EXPECTATIONS = {
  'cheese-shop': {
    minItems: 150,
    minRealOffers: 50,
    minFictionalOffers: 50,
    // the escalation runs across the whole game, so the later levels need the deepest banks
    minExcusesPerLevel: { 1: 90, 2: 100, 3: 100, 4: 100 },
    minCheeseSpecific: 80,
    minPartsCombos: 2000,
    // every one of these must exist as an item and have at least one item-specific excuse
    excuseCoverage: [
      'cheddar', 'stilton', 'brie', 'camembert', 'mozzarella', 'parmesan', 'gouda', 'edam', 'feta', 'gorgonzola', 'emmental',
      'gruyere', 'wensleydale', 'red-leicester', 'double-gloucester', 'cheshire', 'caerphilly', 'lancashire', 'halloumi',
      'roquefort', 'manchego', 'ricotta', 'mascarpone', 'cottage-cheese', 'cream-cheese', 'havarti', 'jarlsberg', 'port-salut',
      'limburger', 'provolone', 'pecorino-romano', 'monterey-jack', 'colby', 'paneer', 'burrata', 'taleggio', 'comte',
      'raclette', 'danish-blue', 'cambozola',
    ],
    // real obscure cheeses the bluff pool may draw on (must exist as tier 3)
    obscureItems: [
      'casu-marzu', 'stinking-bishop', 'milbenkase', 'vieux-boulogne', 'mimolette', 'gammelost', 'mish', 'pule', 'chhurpi',
      'cornish-yarg', 'y-fenni', 'olomoucke-tvarozky', 'oscypek', 'rogue-river-blue', 'cabrales', 'kopanisti', 'torta-del-casar',
      'sage-derby', 'lincolnshire-poacher', 'humboldt-fog', 'bitto', 'stichelton', 'banon', 'livarot', 'isle-of-mull', 'ardrahan',
      'kalari', 'jibneh-arabieh', 'queso-de-valdeon', 'bryndza', 'tete-de-moine', 'vacherin-mont-d-or', 'cashel-blue',
    ],
  },
};

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const GIVEAWAYS = ['invented', 'fictional', 'imaginary', 'made up', 'made-up', "doesn't exist", 'does not exist', 'not real'];
// `tierMin` marks lines the shopkeeper says in escalating tiers 1-4 ({"1": [...], ..., "4": [...]}):
// tier 1 needs `min` lines and each later tier needs `tierMin`.
const LEVELS = [1, 2, 3, 4];
const LINE_RULES = {
  greeting: { vars: ['shop', 'monger'], min: 6, max: 150 },
  roundIntro: { vars: ['round', 'required'], min: 8, tierMin: 5, max: 150, mustHave: ['required'] },
  ask: { vars: [], min: 12, tierMin: 6, max: 60 },
  unknown: { vars: ['input'], min: 10, tierMin: 5, max: 150 },
  category: { vars: ['input'], min: 8, tierMin: 3, max: 150 },
  repeat: { vars: ['item'], min: 10, tierMin: 5, max: 150 },
  confirm: { vars: ['input', 'suggestion'], min: 8, max: 150, mustHave: ['suggestion'] },
  confirmNo: { vars: [], min: 6, max: 150 },
  roundWon: { vars: ['round', 'item', 'points'], min: 6, tierMin: 4, max: 150 },
  giveUp: { vars: ['item'], min: 4, tierMin: 3, max: 150 },
  bluffIntro: { vars: [], min: 8, tierMin: 4, max: 150 },
  bluffPrompt: { vars: [], min: 4, max: 70 },
  bluffWin: { vars: ['name'], min: 6, tierMin: 4, max: 150 },
  bluffLose: { vars: ['name'], min: 6, tierMin: 4, max: 150 },
  gameOver: { vars: ['score', 'rounds'], min: 6, tierMin: 4, max: 150 },
  help: { vars: [], min: 6, max: 60, exact: 6 },
};

const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const words = (text) => new Set(normalise(text).split(' ').filter((w) => w.length > 3));

function jaccard(a, b) {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared / (a.size + b.size - shared || 1);
}

/**
 * @param {object} bundle result of loadShop()
 * @param {string} shopId
 * @returns {{errors:string[], warnings:string[], stats:object}}
 */
export function validateBundle(bundle, shopId) {
  const errors = [];
  const warnings = [];
  const expect = EXPECTATIONS[shopId] ?? {};
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);
  const { config, items, categories, excuses, excuseParts, offers, lines } = bundle;

  // ---- shop.json
  for (const key of ['id', 'name', 'title', 'monger', 'scene', 'rounds', 'scoring', 'bluff', 'files']) {
    if (config[key] === undefined) err(`shop.json: missing "${key}"`);
  }

  // ---- items
  const matcher = new Matcher(items, categories);
  const itemIds = new Set();
  for (const item of items) {
    if (!ID_RE.test(item.id ?? '')) err(`items: bad id "${item.id}"`);
    if (itemIds.has(item.id)) err(`items: duplicate id "${item.id}"`);
    itemIds.add(item.id);
    if (!item.name || typeof item.name !== 'string') err(`items: ${item.id} has no name`);
    if (![1, 2, 3].includes(item.tier)) err(`items: ${item.id} has invalid tier ${item.tier}`);
    if (item.aliases !== undefined && !Array.isArray(item.aliases)) err(`items: ${item.id} aliases is not an array`);
    if (!item.country) warn(`items: ${item.id} has no country`);
  }
  for (const c of matcher.collisions) err(`items: alias collision "${c.key}" between ${c.a} and ${c.b}`);
  for (const category of categories) {
    const hit = matcher.findExact(category);
    if (hit) err(`categories: "${category}" is also the name/alias of item ${hit.id}`);
  }
  if (expect.minItems && items.length < expect.minItems) err(`items: only ${items.length}, need ${expect.minItems}`);
  const tierCounts = { 1: 0, 2: 0, 3: 0 };
  for (const item of items) tierCounts[item.tier] = (tierCounts[item.tier] ?? 0) + 1;
  if (tierCounts[1] < 15) warn(`items: only ${tierCounts[1]} tier-1 items`);

  // ---- kill screen (the last round; clearing it ends the game)
  const killRound = config.rounds?.killScreen;
  if (killRound !== undefined) {
    if (!Number.isInteger(killRound) || killRound < 1) err(`shop.json: rounds.killScreen must be a positive whole number (is ${killRound})`);
    else {
      let needed = 0;
      for (let r = 1; r <= killRound; r++) needed += config.rounds.start + (r - 1) * config.rounds.step;
      if (items.length < needed) err(`items: ${items.length} items cannot fill ${killRound} rounds (the kill screen needs ${needed} distinct items)`);
    }
    const ks = config.killScreen;
    if (!ks) err('shop.json: rounds.killScreen is set but the "killScreen" text block is missing');
    else {
      for (const key of ['error', 'ready', 'subtitle']) if (typeof ks[key] !== 'string' || !ks[key].trim()) err(`shop.json: killScreen.${key} is missing`);
      for (const p of placeholders(ks.error ?? '')) if (!['product', 'total'].includes(p)) err(`shop.json: killScreen.error uses unknown placeholder {${p}}`);
      if (!placeholders(ks.error ?? '').includes('total')) err('shop.json: killScreen.error should contain {total}');
      if (typeof ks.subtitle === 'string' && ks.subtitle.length > 40) err(`shop.json: killScreen.subtitle is ${ks.subtitle.length} chars (max 40)`);
      if (ks.error && ks.ready && config.title && config.product?.singular) {
        const script = buildScript(ks, { title: config.title, product: config.product.singular, total: 9999 });
        for (const step of script) {
          if (step.text.length > 38) err(`shop.json: kill screen line is ${step.text.length} chars (max 38): "${step.text}"`);
          if (toDrawable(step.text) !== step.text) err(`shop.json: kill screen line has characters the font cannot draw: "${step.text}"`);
        }
      }
    }
  }

  for (const id of [...(expect.excuseCoverage ?? []), ...(expect.obscureItems ?? [])]) {
    if (!itemIds.has(id)) err(`items: required id "${id}" is missing`);
  }
  for (const id of expect.obscureItems ?? []) {
    const item = matcher.byId.get(id);
    if (item && item.tier !== 3) err(`items: ${id} should be tier 3 (is ${item.tier})`);
  }

  // ---- excuses
  const ids = new Set();
  const premises = new Map();
  const texts = new Map();
  const perLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let cheeseSpecific = 0;
  const covered = new Set();
  for (const e of excuses) {
    if (ids.has(e.id)) err(`excuses: duplicate id ${e.id}`);
    ids.add(e.id);
    if (!e.premise || !ID_RE.test(e.premise)) err(`excuses: ${e.id} has bad premise "${e.premise}"`);
    if (premises.has(e.premise)) err(`excuses: premise "${e.premise}" used by both ${premises.get(e.premise)} and ${e.id}`);
    premises.set(e.premise, e.id);
    if (!LEVELS.includes(e.level)) err(`excuses: ${e.id} has invalid level ${e.level}`);
    perLevel[e.level] = (perLevel[e.level] ?? 0) + 1;
    if (typeof e.text !== 'string' || !e.text.trim()) {
      err(`excuses: ${e.id} has no text`);
      continue;
    }
    if (e.text.length > 170) err(`excuses: ${e.id} is ${e.text.length} chars (max 170)`);
    for (const p of placeholders(e.text)) if (p !== 'item') err(`excuses: ${e.id} uses unknown placeholder {${p}}`);
    const key = normalise(e.text);
    if (texts.has(key)) err(`excuses: ${e.id} has the same text as ${texts.get(key)}`);
    texts.set(key, e.id);
    if (e.itemIds !== undefined) {
      cheeseSpecific += 1;
      if (!Array.isArray(e.itemIds) || e.itemIds.length === 0) err(`excuses: ${e.id} has an empty itemIds`);
      for (const id of e.itemIds ?? []) {
        if (!itemIds.has(id)) err(`excuses: ${e.id} refers to unknown item "${id}"`);
        covered.add(id);
      }
    }
  }
  for (const id of expect.excuseCoverage ?? []) {
    if (!covered.has(id)) err(`excuses: no item-specific excuse for "${id}"`);
  }
  for (const level of LEVELS) {
    const need = expect.minExcusesPerLevel?.[level];
    if (need && perLevel[level] < need) err(`excuses: only ${perLevel[level]} at level ${level}, need ${need}`);
  }
  if (expect.minCheeseSpecific && cheeseSpecific < expect.minCheeseSpecific) {
    err(`excuses: only ${cheeseSpecific} item-specific excuses, need ${expect.minCheeseSpecific}`);
  }
  // near-duplicate wording is a warning: a human should look at it
  const wordSets = excuses.map((e) => ({ id: e.id, set: words(e.text) }));
  for (let i = 0; i < wordSets.length; i += 1) {
    for (let j = i + 1; j < wordSets.length; j += 1) {
      if (jaccard(wordSets[i].set, wordSets[j].set) >= 0.6) warn(`excuses: ${wordSets[i].id} and ${wordSets[j].id} read very similarly`);
    }
  }

  // ---- excuse parts
  let combos = 0;
  if (excuseParts) {
    const { leads = [], clauses = [], closers = [] } = excuseParts;
    combos = leads.length * clauses.length * closers.length;
    if (leads.length < 12) err(`excuse-parts: ${leads.length} leads (need 12+)`);
    if (clauses.length < 16) err(`excuse-parts: ${clauses.length} clauses (need 16+)`);
    if (closers.length < 12) err(`excuse-parts: ${closers.length} closers (need 12+)`);
    if (expect.minPartsCombos && combos < expect.minPartsCombos) err(`excuse-parts: only ${combos} combinations`);
    const longest = (list) => Math.max(0, ...list.map((s) => s.length));
    const longestItem = Math.max(...items.map((i) => i.name.length));
    const worst = longest(leads) + 1 + longestItem + 1 + longest(clauses) + longest(closers);
    if (worst > 190) err(`excuse-parts: worst-case combination is ${worst} chars (max 190)`);
    for (const group of [leads, clauses, closers]) {
      for (const s of group) for (const p of placeholders(s)) err(`excuse-parts: unexpected placeholder {${p}} in "${s}"`);
    }
    for (const closer of closers) if (!/^[,;:.!?\u2014-]/.test(closer)) err(`excuse-parts: closer must start with punctuation: "${closer}"`);
  }

  // ---- lines
  for (const [key, rule] of Object.entries(LINE_RULES)) {
    const value = lines[key];
    let groups;
    if (rule.tierMin !== undefined) {
      if (!value || Array.isArray(value) || typeof value !== 'object') {
        err(`lines: "${key}" must be written in tiers ${LEVELS.join('-')}, e.g. {"1": [...], "2": [...]}`);
        continue;
      }
      for (const t of Object.keys(value)) if (!LEVELS.includes(Number(t))) err(`lines: "${key}" has unknown tier "${t}"`);
      groups = LEVELS.map((t) => [`${key}.${t}`, value[t], t === 1 ? rule.min : rule.tierMin]);
    } else {
      groups = [[key, value, rule.min]];
    }
    const everything = [];
    for (const [name, list, min] of groups) {
      if (!Array.isArray(list)) {
        err(`lines: "${name}" is missing`);
        continue;
      }
      if (rule.exact ? list.length !== rule.exact : list.length < min) err(`lines: "${name}" has ${list.length} entries (need ${rule.exact ? 'exactly ' : ''}${rule.exact ?? min}${rule.exact ? '' : '+'})`);
      everything.push(...list);
      for (const text of list) {
        if (typeof text !== 'string' || !text.trim()) err(`lines: "${name}" has an empty entry`);
        else if (text.length > rule.max) err(`lines: "${name}" entry is ${text.length} chars (max ${rule.max}): "${text.slice(0, 40)}..."`);
        for (const p of placeholders(text)) if (!rule.vars.includes(p)) err(`lines: "${name}" uses unknown placeholder {${p}}`);
        for (const need of rule.mustHave ?? []) if (!placeholders(text).includes(need)) err(`lines: "${name}" entry lacks {${need}}: "${text}"`);
      }
    }
    if (new Set(everything).size !== everything.length) err(`lines: "${key}" contains duplicates`);
  }
  // sale lines by popularity tier; soldDark is the optional bleaker set used at the top escalation level
  for (const group of ['sold', 'soldDark']) {
    if (group === 'soldDark' && lines.soldDark === undefined) continue;
    for (const tier of ['1', '2', '3']) {
      const list = lines[group]?.[tier];
      if (!Array.isArray(list) || list.length < 6) err(`lines: ${group}.${tier} needs 6+ entries`);
      for (const text of list ?? []) {
        if (text.length > 150) err(`lines: ${group}.${tier} entry is ${text.length} chars`);
        for (const p of placeholders(text)) if (p !== 'item') err(`lines: ${group}.${tier} uses unknown placeholder {${p}}`);
      }
    }
  }
  for (const text of lines.confirm ?? []) {
    if (!/\b(y|yes)\b/i.test(text) || !/\b(n|no)\b/i.test(text)) warn(`lines: confirm should ask for Y or N: "${text}"`);
  }

  // ---- bluff offers
  const offerIds = new Set();
  let real = 0;
  let fictional = 0;
  for (const o of offers) {
    if (!ID_RE.test(o.id ?? '')) err(`bluffs: bad id "${o.id}"`);
    if (offerIds.has(o.id)) err(`bluffs: duplicate id "${o.id}"`);
    offerIds.add(o.id);
    if (typeof o.real !== 'boolean') err(`bluffs: ${o.id} real must be true/false`);
    if (!o.name) err(`bluffs: ${o.id} has no name`);
    if (!o.pitch || o.pitch.length > 170) err(`bluffs: ${o.id} pitch missing or over 170 chars`);
    if (!o.explanation || o.explanation.length > 200) err(`bluffs: ${o.id} explanation missing or over 200 chars (${o.explanation?.length})`);
    if (o.pitch && o.name && !squash(normalise(o.pitch)).includes(squash(normalise(o.name)))) warn(`bluffs: ${o.id} pitch does not contain the name`);
    const lowerPitch = String(o.pitch ?? '').toLowerCase();
    for (const g of GIVEAWAYS) if (lowerPitch.includes(g)) err(`bluffs: ${o.id} pitch gives the answer away ("${g}")`);
    if (o.real) {
      real += 1;
      const item = matcher.byId.get(o.cheeseId);
      if (!item) err(`bluffs: ${o.id} cheeseId "${o.cheeseId}" is not an item`);
      else if (squash(normalise(item.name)) !== squash(normalise(o.name))) err(`bluffs: ${o.id} name "${o.name}" differs from item "${item.name}"`);
      if (!Array.isArray(o.sources) || o.sources.length === 0 || !o.sources.every((s) => /^https?:\/\//.test(s))) err(`bluffs: ${o.id} needs source URLs`);
      if (/^invented/i.test(o.explanation ?? '')) err(`bluffs: real offer ${o.id} explanation starts with "Invented"`);
    } else {
      fictional += 1;
      if (!/^invented!/i.test(o.explanation ?? '')) err(`bluffs: ${o.id} fictional explanation must start with "Invented!"`);
      if (!o.verification) err(`bluffs: ${o.id} fictional offer needs a "verification" note`);
      if (o.cheeseId) err(`bluffs: fictional offer ${o.id} must not have a cheeseId`);
      const exact = matcher.findExact(o.name);
      const close = matcher.findClose(o.name);
      if (exact) err(`bluffs: fictional "${o.name}" matches real item ${exact.id}`);
      else if (close) err(`bluffs: fictional "${o.name}" is a near-spelling of real item ${close.item.id}`);
      if (matcher.isCategory(o.name)) err(`bluffs: fictional "${o.name}" is just a category word`);
    }
  }
  if (expect.minRealOffers && real < expect.minRealOffers) err(`bluffs: only ${real} real offers, need ${expect.minRealOffers}`);
  if (expect.minFictionalOffers && fictional < expect.minFictionalOffers) err(`bluffs: only ${fictional} fictional offers, need ${expect.minFictionalOffers}`);
  const names = offers.map((o) => squash(normalise(o.name)));
  if (new Set(names).size !== names.length) err('bluffs: two offers share a name');

  // ---- banned (recognisably borrowed) phrases anywhere in player-facing text
  const allText = [
    ...excuses.map((e) => [`excuse ${e.id}`, e.text]),
    ...offers.flatMap((o) => [[`offer ${o.id} pitch`, o.pitch], [`offer ${o.id} explanation`, o.explanation]]),
    ...(excuseParts ? [...excuseParts.leads, ...excuseParts.clauses, ...excuseParts.closers].map((s) => ['excuse part', s]) : []),
    ...Object.entries(lines).flatMap(([k, v]) => (Array.isArray(v) ? v : Object.values(v)).flat().map((s) => [`line ${k}`, s])),
    ...Object.entries(config.killScreen ?? {}).map(([k, v]) => [`shop.json killScreen.${k}`, v]),
  ];
  for (const [where, text] of allText) {
    const lower = String(text ?? '').toLowerCase();
    for (const phrase of BANNED_PHRASES) {
      const re = new RegExp(`(^|[^a-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`);
      if (re.test(lower)) err(`${where}: contains banned phrase "${phrase}"`);
    }
  }

  return {
    errors,
    warnings,
    stats: { items: items.length, tierCounts, categories: categories.length, excuses: excuses.length, perLevel, cheeseSpecific, combos, offers: offers.length, real, fictional },
  };
}

export async function validateShop(shopId, base = shopsDir) {
  const bundle = await loadShop(shopId, nodeReader(base));
  return { bundle, ...validateBundle(bundle, shopId) };
}

async function cli() {
  const readJson = nodeReader();
  const index = await loadShopIndex(readJson);
  let failed = false;
  for (const shop of index.shops) {
    let result;
    try {
      result = await validateShop(shop.id);
    } catch (error) {
      console.error(`\n[${shop.id}] could not load: ${error.message}`);
      failed = true;
      continue;
    }
    console.log(`\n[${shop.id}] ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
    console.log(JSON.stringify(result.stats));
    for (const w of result.warnings) console.log(`  warn  ${w}`);
    for (const e of result.errors) console.log(`  ERROR ${e}`);
    if (result.errors.length) failed = true;
  }
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await cli();

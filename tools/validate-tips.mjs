// Validation for tips.json: the hints shown on the title screen and the loading screens.
// Tips exist to point players at the pet hates, so they may name a hate's product, but they must stay cryptic about
// what happens on a second ask: no threats, no mention of ejection, and nothing that reads as a warning.
import { WARN_THREAT_RE } from './validate-pethates.mjs';
import { TIP } from '../src/scenes/walk.js';
import { wrapText } from '../src/render/screen.js';

export const TIP_MIN_LENGTH = 20;
export const TIP_MAX_LENGTH = 150;
export const MIN_ANY_TIPS = 6;
export const MIN_GROUP_TIPS = 2;
const ASCII_RE = /^[\x20-\x7e]*$/;

/** Words that would tell the player what a second ask costs, on top of the first-offence warning words. */
export const TIP_THREAT_RE = /\b(once|eject(ed|s|ion)?|cages?|caged|punish(ed|es|ment)?|penalty|penalties|game over|strikes?|evict(ed)?|expel(led)?|lose the game|end the game)\b/i;

/**
 * @param {object} opts
 * @param {unknown} opts.doc the parsed tips.json
 * @param {Set<string>} opts.tripIds ids of the errands and mazes, each of which may have its own group
 * @param {object[]} opts.hates every pet hate in the game, used to warn when no tip mentions one
 * @param {(message:string)=>void} opts.err
 * @param {(message:string)=>void} opts.warn
 * @param {(where:string, text:string)=>void} [opts.collect] receives every tip, for the banned-phrase scan
 */
export function validateTips({ doc, tripIds = new Set(), hates = [], err, warn, collect = null }) {
  const stats = { groups: 0, tips: 0 };
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    err('tips.json must be an object');
    return stats;
  }
  if (doc.chance !== undefined && !(typeof doc.chance === 'number' && doc.chance >= 0 && doc.chance <= 1)) {
    err(`tips.json: chance must be a number from 0 to 1 (is ${JSON.stringify(doc.chance)})`);
  }
  const groups = doc.groups;
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) {
    err('tips.json: groups must be an object');
    return stats;
  }

  const known = new Set(['any', 'shop', 'duel', ...tripIds]);
  const seen = new Map();
  const everyTip = [];
  for (const [name, tips] of Object.entries(groups)) {
    const scope = `tips.json: groups.${name}`;
    stats.groups += 1;
    if (!known.has(name)) err(`${scope} is not a group the game uses (expected ${[...known].join(', ')})`);
    if (!Array.isArray(tips)) {
      err(`${scope} must be a list`);
      continue;
    }
    const minimum = name === 'any' ? MIN_ANY_TIPS : MIN_GROUP_TIPS;
    if (tips.length < minimum) err(`${scope} needs at least ${minimum} tips (has ${tips.length})`);
    for (const [index, tip] of tips.entries()) {
      const label = `${scope}[${index}]`;
      if (typeof tip !== 'string' || !tip.trim()) {
        err(`${label} must be a non-empty string`);
        continue;
      }
      stats.tips += 1;
      everyTip.push(tip);
      collect?.(label, tip);
      const key = tip.trim().toLowerCase();
      if (seen.has(key)) err(`${label} repeats ${seen.get(key)}`);
      else seen.set(key, label);
      if (tip !== tip.trim()) err(`${label} has spaces at the start or end`);
      if (!ASCII_RE.test(tip)) err(`${label} must use plain ASCII (no curly quotes or dashes)`);
      if (/[{}]/.test(tip)) err(`${label} must not hold {placeholders}; tips are plain text`);
      if (tip.length < TIP_MIN_LENGTH || tip.length > TIP_MAX_LENGTH) {
        err(`${label} must be ${TIP_MIN_LENGTH}-${TIP_MAX_LENGTH} characters (is ${tip.length})`);
      }
      const rows = wrapText(tip.toUpperCase(), TIP.cols).length;
      if (rows > TIP.maxRows) err(`${label} wraps to ${rows} rows at ${TIP.cols} columns; the loading screen holds ${TIP.maxRows}`);
      const threat = tip.match(WARN_THREAT_RE) ?? tip.match(TIP_THREAT_RE);
      if (threat) err(`${label} says "${threat[0]}"; tips must not hint at what a repeat costs`);
    }
  }
  if (!groups.any) err('tips.json: groups.any is required (it is mixed into every loading screen)');
  for (const id of tripIds) {
    if (!groups[id]) warn(`tips.json: no tips for the ${id} trip, so its loading screen only shows general tips`);
  }

  // The point of a tip is to send the player after a pet hate, so each hate should be named in at least one.
  const text = everyTip.join(' ').toLowerCase();
  for (const hate of hates) {
    if (!(hate.words ?? []).some((word) => text.includes(String(word).toLowerCase()))) {
      warn(`tips.json: no tip mentions the "${hate.id}" pet hate`);
    }
  }
  return stats;
}

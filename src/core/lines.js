// Serves dialogue lines from shuffled "bags" so a line is not repeated until the others have been used.
import { shuffle } from './rng.js';
import { format } from './text.js';

export class LinePicker {
  constructor(lines, rng) {
    this.lines = lines;
    this.rng = rng;
    this.bags = new Map();
    this.last = new Map();
  }

  /** Resolves a key to its list and a bag key. Tiered groups ({"1": [...], "2": [...]}) use the nearest tier to `level`. */
  #resolve(key, level) {
    const [group, sub] = key.split('.');
    const value = this.lines[group];
    if (sub !== undefined) return { list: Array.isArray(value?.[sub]) ? value[sub] : [], bagKey: key };
    if (Array.isArray(value)) return { list: value, bagKey: key };
    if (!value || typeof value !== 'object') return { list: [], bagKey: key };
    const tiers = Object.keys(value).map(Number).filter((t) => Array.isArray(value[t]) && value[t].length > 0);
    if (tiers.length === 0) return { list: [], bagKey: key };
    const nearest = tiers.reduce((best, t) => (Math.abs(t - level) < Math.abs(best - level) ? t : best));
    return { list: value[nearest], bagKey: `${key}@${nearest}` };
  }

  /**
   * @param {string} key e.g. "unknown" or "sold.2"
   * @param {object} vars placeholder values
   * @param {number} level escalation level, used by lines authored in tiers
   */
  line(key, vars = {}, level = 1) {
    const { list, bagKey } = this.#resolve(key, level);
    if (list.length === 0) return '';
    let bag = this.bags.get(bagKey);
    if (!bag || bag.length === 0) {
      bag = shuffle(this.rng, list);
      // avoid an immediate repeat across a refill
      if (list.length > 1 && bag[bag.length - 1] === this.last.get(bagKey)) bag.unshift(bag.pop());
      this.bags.set(bagKey, bag);
    }
    const text = bag.pop();
    this.last.set(bagKey, text);
    return format(text, vars);
  }

  /** Every line of a group's nearest tier, in authored order and with no bag (for set pieces such as a rant). */
  sequence(key, vars = {}, level = 1) {
    const { list } = this.#resolve(key, level);
    return list.map((text) => format(text, vars));
  }

  reset() {
    this.bags.clear();
    this.last.clear();
  }
}

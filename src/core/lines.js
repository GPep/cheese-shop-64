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

  #list(key) {
    const [group, sub] = key.split('.');
    const value = this.lines[group];
    const list = sub !== undefined ? value?.[sub] : value;
    return Array.isArray(list) ? list : [];
  }

  /** @param {string} key e.g. "unknown" or "sold.2" */
  line(key, vars = {}) {
    const list = this.#list(key);
    if (list.length === 0) return '';
    let bag = this.bags.get(key);
    if (!bag || bag.length === 0) {
      bag = shuffle(this.rng, list);
      // avoid an immediate repeat across a refill
      if (list.length > 1 && bag[bag.length - 1] === this.last.get(key)) bag.unshift(bag.pop());
      this.bags.set(key, bag);
    }
    const text = bag.pop();
    this.last.set(key, text);
    return format(text, vars);
  }

  reset() {
    this.bags.clear();
    this.last.clear();
  }
}

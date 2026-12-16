// Loading-screen and title-screen tips: short hints, mostly nudging the player towards a shopkeeper's pet hates.
// A tip is drawn from the groups for where the player is going, plus the shared "any" group, and none is shown
// twice until the whole pool has been seen.
import { pick } from './rng.js';

export const DEFAULT_TIP_CHANCE = 0.6;

export class TipPicker {
  /**
   * @param {{chance?:number, groups?:Record<string,string[]>}|null} doc the shop's tips file, or null for a shop without tips
   * @param {() => number} rng
   */
  constructor(doc, rng) {
    this.groups = doc?.groups ?? {};
    this.chance = Number.isFinite(doc?.chance) ? doc.chance : DEFAULT_TIP_CHANCE;
    this.rng = rng;
    this.seen = new Set();
    this.last = null;
  }

  /** Every group the document defines. */
  topics() {
    return Object.keys(this.groups);
  }

  /** Every tip that can be shown for these groups, without duplicates. */
  pool(...topics) {
    const lists = [...topics, 'any'].map((topic) => this.groups[topic] ?? []);
    return [...new Set(lists.flat())];
  }

  /** The next tip for the given groups, or null when there are none. */
  next(...topics) {
    const pool = this.pool(...topics);
    if (pool.length === 0) return null;
    let fresh = pool.filter((tip) => !this.seen.has(tip));
    if (fresh.length === 0) {
      for (const tip of pool) this.seen.delete(tip);
      fresh = pool.length > 1 ? pool.filter((tip) => tip !== this.last) : pool;
    }
    const tip = pick(this.rng, fresh);
    this.seen.add(tip);
    this.last = tip;
    return tip;
  }

  /** A tip about `chance` of the time, for the loading screens ("occasionally"). */
  maybe(...topics) {
    return this.rng() < this.chance ? this.next(...topics) : null;
  }
}

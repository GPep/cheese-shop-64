// Errands: a shop the player is sent to mid-game (the wine merchant, the bakery) to coax one product out of a
// lookalike shopkeeper. Same rules as the main shop: distinct names, aliases and typos recognised, a go only
// counts for a valid new product, and the keeper sells on the last go. Each errand owns its catalogue, excuses and lines.
import { Matcher } from './matcher.js';
import { ExcusePicker } from './excuses.js';
import { LinePicker } from './lines.js';

export const DEFAULT_ERRAND_REQUIRED = 5;

export class Errand {
  /**
   * @param {object} def one errand file: { id, afterRound, required, theme, categories, rants, examples, petHates, items, excuses, lines }
   * @param {() => number} rng
   * @param {{itemSpecificChance?: number}} options
   */
  constructor(def, rng, options = {}) {
    this.def = def;
    this.id = def.id;
    this.afterRound = def.afterRound;
    this.required = def.required ?? DEFAULT_ERRAND_REQUIRED;
    this.theme = def.theme;
    this.petHates = new Map((def.petHates ?? []).map((h) => [h.id, h]));
    // a rant is the keeper's set piece for a family word such as "red wine": it plays in full once, then in brief
    this.rants = new Map((def.rants ?? []).map((r) => [r.id, r]));
    this.matcher = new Matcher(def.items, def.categories ?? [], [...this.petHates.values()], [...this.rants.values()]);
    this.excuses = new ExcusePicker(def.excuses ?? [], null, rng, options);
    this.lines = new LinePicker(def.lines ?? {}, rng);
    this.reset();
  }

  reset() {
    this.excuses.reset();
    this.lines.reset();
    this.requested = [];
    this.ids = new Set();
    this.heardRants = new Set();
    this.count = 0;
    this.done = false;
  }

  get label() {
    return this.theme.label;
  }

  get noun() {
    return this.theme.noun;
  }

  /**
   * Up to `n` product names the keeper can offer as examples ("Bloomer, Baguette or Sourdough"), skipping any already
   * asked for. The file's own `examples` come first; common products fill in once those have gone.
   */
  suggest(n = 3) {
    const byId = new Map(this.def.items.map((item) => [item.id, item]));
    const authored = (this.def.examples ?? []).map((id) => byId.get(id)).filter(Boolean);
    const common = this.def.items.filter((item) => item.tier === 1);
    const names = [...new Set([...authored, ...common, ...this.def.items])]
      .filter((item) => !this.ids.has(item.id))
      .slice(0, n)
      .map((item) => item.name);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : (names[0] ?? '');
  }

  /** What the UI needs to know about the shop being visited. */
  get view() {
    const { name, place, door, keeper, scene } = this.theme;
    return { id: this.id, name, place, door, keeper, scene };
  }
}

/** Knows which errands exist, which are done, and which one the player owes a visit to next. */
export class ErrandDirector {
  constructor(defs = [], rng, options = {}) {
    this.errands = defs.map((def) => new Errand(def, rng, options));
  }

  reset() {
    for (const errand of this.errands) errand.reset();
  }

  /** The first unfinished errand due once `round` has been cleared, or null. */
  dueAfter(round) {
    return this.errands.find((e) => !e.done && e.afterRound <= round) ?? null;
  }
}

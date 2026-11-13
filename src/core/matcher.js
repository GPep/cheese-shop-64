// Matches what the player typed to an item in the catalogue (aliases, accents, filler words, typos).
import { candidates, distance, normalise, squash } from './text.js';

export const MatchStatus = Object.freeze({
  MATCH: 'match', // unambiguous hit; counts
  CONFIRM: 'confirm', // close spelling; ask the player "did you mean X?"
  REPEAT: 'repeat', // recognised but already requested
  CATEGORY: 'category', // a whole family ("blue cheese"), not a specific item; `topic` names the family when it has a rant
  PET_HATE: 'petHate', // a word the shopkeeper cannot bear to hear (the "blue cheese" and "vegan cheese" jokes)
  UNKNOWN: 'unknown',
  EMPTY: 'empty',
});

// Longer names tolerate more typos; very short names must be exact.
export function maxDistanceFor(len) {
  if (len <= 4) return 0;
  if (len <= 8) return 1;
  return 2;
}

export class Matcher {
  /**
   * @param {{id:string,name:string,aliases?:string[],tier:number}[]} items
   * @param {string[]} categories generic family words that are not specific items
   * @param {{id:string, words:string[]}[]} petHates words that provoke the shopkeeper (checked after exact item matches)
   * @param {{id:string, words:string[]}[]} topics family words the shopkeeper has a lot to say about ("red wine");
   *   they are categories too, but the match says which topic was named
   */
  constructor(items, categories = [], petHates = [], topics = []) {
    this.items = items;
    this.byId = new Map(items.map((i) => [i.id, i]));
    this.exact = new Map();
    this.keys = [];
    this.collisions = [];
    for (const item of items) {
      for (const label of [item.name, ...(item.aliases ?? [])]) {
        const key = squash(normalise(label));
        if (!key) continue;
        const existing = this.exact.get(key);
        if (existing && existing !== item) {
          this.collisions.push({ key, a: existing.id, b: item.id });
          continue;
        }
        if (!existing) {
          this.exact.set(key, item);
          this.keys.push({ key, item });
        }
      }
    }
    this.categories = new Set(categories.map((c) => squash(normalise(c))).filter(Boolean));
    this.topicWords = new Map();
    for (const { id, words = [] } of topics) {
      for (const word of words) {
        const key = squash(normalise(word));
        if (!key) continue;
        this.categories.add(key);
        if (!this.topicWords.has(key)) this.topicWords.set(key, id);
      }
    }
    this.petHateWords = new Map();
    for (const { id, words = [] } of petHates) {
      for (const word of words) {
        const key = squash(normalise(word));
        if (key && !this.petHateWords.has(key)) this.petHateWords.set(key, id);
      }
    }
  }

  /** Looks up an exact (alias-aware) hit for a bare name, ignoring filler words and typos. */
  findExact(input) {
    for (const c of candidates(input)) {
      const item = this.exact.get(squash(c));
      if (item) return item;
    }
    return null;
  }

  /** Finds the closest item within the typo tolerance, or null. */
  findClose(input) {
    let best = null;
    for (const c of candidates(input)) {
      const sq = squash(c);
      if (sq.length < 4) continue;
      for (const { key, item } of this.keys) {
        const max = maxDistanceFor(key.length);
        if (max === 0 || Math.abs(sq.length - key.length) > max) continue;
        const d = distance(sq, key, max);
        if (d > max) continue;
        if (
          !best ||
          d < best.distance ||
          (d === best.distance && (item.tier < best.item.tier || (item.tier === best.item.tier && item.name < best.item.name)))
        ) {
          best = { item, distance: d };
        }
      }
    }
    return best;
  }

  isCategory(input) {
    return candidates(input).some((c) => this.categories.has(squash(c)));
  }

  /** The id of the topic ("red wine") the input names, or null. */
  topicFor(input) {
    if (this.topicWords.size === 0) return null;
    for (const c of candidates(input)) {
      const id = this.topicWords.get(squash(c));
      if (id !== undefined) return id;
    }
    return null;
  }

  /** The id of the pet hate the input names, or null. */
  petHateFor(input) {
    if (this.petHateWords.size === 0) return null;
    for (const c of candidates(input)) {
      const id = this.petHateWords.get(squash(c));
      if (id !== undefined) return id;
    }
    return null;
  }

  isPetHate(input) {
    return this.petHateFor(input) !== null;
  }

  /**
   * @param {string} input what the player typed
   * @param {Set<string>|string[]} requested ids already requested
   */
  match(input, requested = new Set()) {
    const used = requested instanceof Set ? requested : new Set(requested);
    if (!normalise(input)) return { status: MatchStatus.EMPTY };

    const exact = this.findExact(input);
    if (exact) {
      return used.has(exact.id)
        ? { status: MatchStatus.REPEAT, item: exact, fuzzy: false }
        : { status: MatchStatus.MATCH, item: exact };
    }
    const hate = this.petHateFor(input);
    if (hate !== null) return { status: MatchStatus.PET_HATE, id: hate };
    const topic = this.topicFor(input);
    if (topic !== null) return { status: MatchStatus.CATEGORY, topic };
    if (this.isCategory(input)) return { status: MatchStatus.CATEGORY };

    const close = this.findClose(input);
    if (close) {
      return used.has(close.item.id)
        ? { status: MatchStatus.REPEAT, item: close.item, fuzzy: true }
        : { status: MatchStatus.CONFIRM, item: close.item, distance: close.distance };
    }
    return { status: MatchStatus.UNKNOWN };
  }
}

// Picks the shopkeeper's refusals. Never reuses an excuse (by id, rendered text or comic premise),
// escalates with the round's progress, and degrades gracefully when the authored bank runs dry.
import { format } from './text.js';
import { pick, randInt } from './rng.js';

export const ExcuseKind = Object.freeze({ AUTHORED: 'authored', GENERATED: 'generated', GIVE_UP: 'giveUp' });

// wording that differs only by case, spacing or trailing punctuation counts as the same excuse
const textKey = (text) => text.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.!?]+$/, '').trim();

/**
 * Maps progress to an escalation level: 1 plus the number of thresholds passed (so three thresholds give 1-4).
 * With only a round's own progress the level resets every round. Passing `totalRounds` and a `withinRoundWeight`
 * below 1 blends in how far through the whole game the player is, so the shopkeeper keeps getting worse.
 * @param {{round?: number, totalRounds?: number, withinRoundWeight?: number}} context
 */
export function levelForProgress(requestIndex, required, thresholds = [0.34, 0.67], context = {}) {
  const within = required > 0 ? Math.min(1, requestIndex / required) : 1;
  const { round = 1, totalRounds = 0, withinRoundWeight = 1 } = context;
  let progress = within;
  if (totalRounds > 0 && withinRoundWeight < 1) {
    const game = Math.min(1, (round - 1 + within) / totalRounds);
    progress = (1 - withinRoundWeight) * game + withinRoundWeight * within;
  }
  return 1 + thresholds.filter((t) => progress > t).length;
}

export class ExcusePicker {
  /**
   * @param {{id:string,premise:string,level:number,text:string,itemIds?:string[]}[]} bank
   * @param {{leads:string[],clauses:string[],closers:string[]}|null} parts fallback generator material
   * @param {() => number} rng
   * @param {{itemSpecificChance?: number}} options
   */
  constructor(bank, parts, rng, options = {}) {
    this.bank = bank;
    this.parts = parts && parts.leads?.length && parts.clauses?.length && parts.closers?.length ? parts : null;
    this.rng = rng;
    this.itemSpecificChance = options.itemSpecificChance ?? 0.85;
    this.reset();
  }

  reset() {
    this.usedIds = new Set();
    this.usedPremises = new Set();
    this.usedTexts = new Set();
    this.usedCombos = new Set();
  }

  get generatorCapacity() {
    return this.parts ? this.parts.leads.length * this.parts.clauses.length * this.parts.closers.length : 0;
  }

  /** How many authored excuses are still unused (premise-aware). */
  remainingAuthored() {
    return this.bank.filter((e) => this.#isFree(e)).length;
  }

  #isFree(e) {
    return !this.usedIds.has(e.id) && !this.usedPremises.has(e.premise);
  }

  #closest(list, level) {
    let best = [];
    let bestDiff = Infinity;
    for (const e of list) {
      const diff = Math.abs((e.level ?? level) - level);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = [e];
      } else if (diff === bestDiff) {
        best.push(e);
      }
    }
    return pick(this.rng, best);
  }

  #authored(item, level) {
    const free = this.bank.filter((e) => this.#isFree(e));
    const forItem = free.filter((e) => e.itemIds?.includes(item.id));
    // an item-specific excuse is only preferred when its tone is close to the level, so late rounds stay grim
    const specific = forItem.filter((e) => Math.abs((e.level ?? level) - level) <= 1);
    const generic = free.filter((e) => !e.itemIds || e.itemIds.length === 0);

    let chosen = null;
    if (specific.length && (generic.length === 0 || this.rng() < this.itemSpecificChance)) {
      chosen = this.#closest(specific, level);
    } else if (generic.length) {
      chosen = this.#closest(generic, level);
    } else if (forItem.length) {
      chosen = this.#closest(forItem, level);
    }
    return chosen;
  }

  #generated(item) {
    if (!this.parts) return null;
    const { leads, clauses, closers } = this.parts;
    const total = leads.length * clauses.length * closers.length;
    const render = (l, c, k) => `${leads[l]} ${item.name} ${clauses[c]}${closers[k]}`;
    const candidate = (l, c, k) => {
      const key = `${l}|${c}|${k}`;
      if (this.usedCombos.has(key)) return null;
      const text = render(l, c, k);
      return this.usedTexts.has(textKey(text)) ? null : { key, text };
    };
    for (let attempt = 0; attempt < 40; attempt++) {
      const found = candidate(randInt(this.rng, leads.length), randInt(this.rng, clauses.length), randInt(this.rng, closers.length));
      if (found) return found;
    }
    // Dense usage: scan for any unused combination.
    if (this.usedCombos.size >= total) return null;
    for (let l = 0; l < leads.length; l++)
      for (let c = 0; c < clauses.length; c++)
        for (let k = 0; k < closers.length; k++) {
          const found = candidate(l, c, k);
          if (found) return found;
        }
    return null;
  }

  /**
   * @param {{item:{id:string,name:string}, level:number}} request
   * @returns {{kind:string, text?:string, id?:string, premise?:string, level?:number}}
   */
  next({ item, level }) {
    for (let guard = 0; guard < 8; guard++) {
      const e = this.#authored(item, level);
      if (!e) break;
      const text = format(e.text, { item: item.name });
      this.usedIds.add(e.id);
      this.usedPremises.add(e.premise);
      if (this.usedTexts.has(textKey(text))) continue; // identical wording already shown: skip silently
      this.usedTexts.add(textKey(text));
      return { kind: ExcuseKind.AUTHORED, text, id: e.id, premise: e.premise, level: e.level };
    }
    const g = this.#generated(item);
    if (g) {
      this.usedCombos.add(g.key);
      this.usedTexts.add(textKey(g.text));
      return { kind: ExcuseKind.GENERATED, text: g.text, id: `gen:${g.key}`, premise: `gen:${g.key}`, level };
    }
    return { kind: ExcuseKind.GIVE_UP };
  }
}

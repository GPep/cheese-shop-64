// Picks the shopkeeper's refusals. Never reuses an excuse (by id, rendered text or comic premise),
// escalates with the round's progress, and degrades gracefully when the authored bank runs dry.
import { format } from './text.js';
import { pick, randInt } from './rng.js';

export const ExcuseKind = Object.freeze({ AUTHORED: 'authored', GENERATED: 'generated', GIVE_UP: 'giveUp' });

/** Maps progress through a round to an escalation level (1 calm, 2 flustered, 3 desperate). */
export function levelForProgress(requestIndex, required, thresholds = [0.34, 0.67]) {
  const progress = required > 0 ? requestIndex / required : 1;
  if (progress <= thresholds[0]) return 1;
  if (progress <= thresholds[1]) return 2;
  return 3;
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
    const specific = free.filter((e) => e.itemIds?.includes(item.id));
    const generic = free.filter((e) => !e.itemIds || e.itemIds.length === 0);

    let chosen = null;
    if (specific.length && (generic.length === 0 || this.rng() < this.itemSpecificChance)) {
      chosen = this.#closest(specific, level);
    } else if (generic.length) {
      chosen = this.#closest(generic, level);
    }
    return chosen;
  }

  #generated(item) {
    if (!this.parts) return null;
    const { leads, clauses, closers } = this.parts;
    const total = leads.length * clauses.length * closers.length;
    const render = (l, c, k) => `${leads[l]} ${item.name} ${clauses[c]}${closers[k]}`;
    for (let attempt = 0; attempt < 40; attempt++) {
      const l = randInt(this.rng, leads.length);
      const c = randInt(this.rng, clauses.length);
      const k = randInt(this.rng, closers.length);
      const key = `${l}|${c}|${k}`;
      if (!this.usedCombos.has(key)) return { key, text: render(l, c, k) };
    }
    // Dense usage: scan for any unused combination.
    if (this.usedCombos.size >= total) return null;
    for (let l = 0; l < leads.length; l++)
      for (let c = 0; c < clauses.length; c++)
        for (let k = 0; k < closers.length; k++) {
          const key = `${l}|${c}|${k}`;
          if (!this.usedCombos.has(key)) return { key, text: render(l, c, k) };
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
      if (this.usedTexts.has(text)) continue; // identical wording already shown: skip silently
      this.usedTexts.add(text);
      return { kind: ExcuseKind.AUTHORED, text, id: e.id, premise: e.premise, level: e.level };
    }
    const g = this.#generated(item);
    if (g) {
      this.usedCombos.add(g.key);
      this.usedTexts.add(g.text);
      return { kind: ExcuseKind.GENERATED, text: g.text, id: `gen:${g.key}`, premise: `gen:${g.key}`, level };
    }
    return { kind: ExcuseKind.GIVE_UP };
  }
}

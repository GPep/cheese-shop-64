// Bonus levels: a scheduled side-quest where the player duels a lookalike shopkeeper with multiple-choice riddles.
// Pure logic: the Game feeds it answers, the UI draws whatever it reports.
import { randInt, shuffle } from './rng.js';
import { LinePicker } from './lines.js';

const DEFAULTS = { hearts: 3, riddlesToWin: 4, minRequestIndex: 2, schedule: [] };
const DISTANCE_WEIGHT = [6, 3, 1];

export const CHOICE_LETTERS = ['A', 'B', 'C', 'D'];

/**
 * A rare cheese to hand over as a prize: one of the listed `ids` if any is still free, otherwise any unused cheese
 * of the rarest tier left. Null when nothing is left.
 */
export function pickRarePrize(rng, ids, items, requestedIds) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const listed = ids.filter((id) => byId.has(id) && !requestedIds.has(id)).map((id) => byId.get(id));
  const unused = items.filter((i) => !requestedIds.has(i.id));
  const rarest = Math.max(0, ...unused.map((i) => i.tier ?? 0));
  const pool = listed.length ? listed : unused.filter((i) => i.tier === rarest);
  return pool.length ? pool[randInt(rng, pool.length)] : null;
}

/** One duel: the player has `hearts` lives and wins by answering `toWin` riddles correctly. */
export class Fight {
  /**
   * @param {{theme: object, hearts: number, toWin: number, nextRiddle: () => object, rng: () => number}} options
   */
  constructor({ theme, hearts, toWin, nextRiddle, rng }) {
    this.theme = theme;
    this.maxHearts = hearts;
    this.hearts = hearts;
    this.toWin = toWin;
    this.correct = 0;
    this.number = 0;
    this.result = null; // null | 'won' | 'lost'
    this.current = null;
    this.rng = rng;
    this.nextRiddle = nextRiddle;
    this.#deal();
  }

  #deal() {
    const riddle = this.nextRiddle();
    this.number += 1;
    const choices = shuffle(this.rng, [riddle.answer, ...riddle.distractors]);
    this.current = { riddle, choices, correctIndex: choices.indexOf(riddle.answer) };
  }

  get foeHp() {
    return this.toWin - this.correct;
  }

  /** What the UI may show. The right answer stays hidden until it has been chosen. */
  get view() {
    return {
      theme: this.theme.id,
      number: this.number,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      foeHp: this.foeHp,
      foeMax: this.toWin,
      question: this.current?.riddle.question ?? '',
      choices: this.current ? this.current.choices.slice() : [],
    };
  }

  /** @returns {null | object} null when the answer is not valid (or the fight is over) */
  answer(index) {
    const cur = this.current;
    if (this.result || !cur || !Number.isInteger(index) || index < 0 || index >= cur.choices.length) return null;
    const correct = index === cur.correctIndex;
    if (correct) this.correct += 1;
    else this.hearts -= 1;
    if (this.correct >= this.toWin) this.result = 'won';
    else if (this.hearts <= 0) this.result = 'lost';
    const out = {
      correct,
      choiceIndex: index,
      correctIndex: cur.correctIndex,
      answer: cur.riddle.answer,
      explanation: cur.riddle.explanation,
      hearts: this.hearts,
      foeHp: this.foeHp,
      result: this.result,
    };
    if (!this.result) this.#deal();
    return out;
  }
}

export class BonusDirector {
  /**
   * @param {object} config shop.json "bonus" block: hearts, riddlesToWin, minRequestIndex, schedule [{round, theme, difficulty?}]
   * @param {object[]} themes bonus.json themes
   * @param {object[]} riddles riddles.json riddles
   * @param {() => number} rng
   */
  constructor(config, themes, riddles, rng) {
    this.config = { ...DEFAULTS, ...(config ?? {}) };
    this.themes = new Map((themes ?? []).map((t) => [t.id, t]));
    this.riddles = riddles ?? [];
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.usedRiddleIds = new Set();
    this.plan = null;
    this.fightsStarted = 0;
    this.pickers = new Map();
  }

  /** True when a bonus level is still to come in the current round. */
  get planned() {
    return this.plan !== null;
  }

  /** Call at the start of every round. Never schedules on the final round or when the data is missing. */
  startRound(round, { required, final = false } = {}) {
    this.plan = null;
    if (final || this.riddles.length === 0) return;
    const entry = this.config.schedule.find((e) => e.round === round);
    const theme = entry ? this.themes.get(entry.theme) : null;
    if (!theme) return;
    const last = required - 1; // never on the request that would complete the round
    if (last < 1) return;
    const first = Math.min(Math.max(1, this.config.minRequestIndex), last);
    this.plan = { theme, difficulty: entry.difficulty ?? null, at: first + randInt(this.rng, last - first + 1) };
  }

  /** Call after each accepted request. */
  shouldTrigger(requestIndex) {
    return this.plan !== null && requestIndex >= this.plan.at;
  }

  /** Starts the planned duel. */
  begin() {
    const { theme, difficulty } = this.plan;
    this.plan = null;
    this.fightsStarted += 1;
    const inFight = new Set();
    const fight = new Fight({
      theme,
      hearts: this.config.hearts,
      toWin: this.config.riddlesToWin,
      rng: this.rng,
      nextRiddle: () => this.#nextRiddle(difficulty, inFight),
    });
    return { theme, fight };
  }

  /** Picks an unused riddle, preferring ones near the target difficulty. Recycles the bank only if it runs dry. */
  #nextRiddle(difficulty, inFight) {
    let pool = this.riddles.filter((r) => !this.usedRiddleIds.has(r.id));
    if (pool.length === 0) {
      this.usedRiddleIds = new Set(inFight);
      pool = this.riddles.filter((r) => !inFight.has(r.id));
      if (pool.length === 0) pool = this.riddles;
    }
    const riddle = this.#weighted(pool, difficulty);
    this.usedRiddleIds.add(riddle.id);
    inFight.add(riddle.id);
    return riddle;
  }

  #weighted(pool, difficulty) {
    if (difficulty === null || difficulty === undefined) return pool[randInt(this.rng, pool.length)];
    const weights = pool.map((r) => DISTANCE_WEIGHT[Math.min(DISTANCE_WEIGHT.length - 1, Math.abs((r.difficulty ?? difficulty) - difficulty))]);
    let roll = this.rng() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i += 1) {
      roll -= weights[i];
      if (roll < 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  /**
   * The cheese the vanquished shopkeeper hands over to keep: always a rare one. A themed treasure if one is
   * still free, otherwise any obscure (tier 3) cheese, then the next rarest. Null when nothing is left.
   */
  pickTreasure(theme, items, requestedIds) {
    return pickRarePrize(this.rng, theme.treasure ?? [], items, requestedIds);
  }

  /** Theme dialogue (send-off, taunts, reactions), served from non-repeating bags and tiered by escalation level. */
  line(themeId, key, vars, level) {
    let picker = this.pickers.get(themeId);
    if (!picker) {
      picker = new LinePicker(this.themes.get(themeId)?.lines ?? {}, this.rng);
      this.pickers.set(themeId, picker);
    }
    return picker.line(key, vars, level);
  }
}

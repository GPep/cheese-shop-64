// The game state machine. Pure logic: no DOM, no timers. The UI feeds it text and renders the events it returns.
import { Matcher, MatchStatus } from './matcher.js';
import { ExcusePicker, ExcuseKind, levelForProgress } from './excuses.js';
import { BluffDirector, BluffChoice } from './bluff.js';
import { LinePicker } from './lines.js';
import { scoreRoundComplete, scoreBluffWin } from './scoring.js';
import { defaultRng } from './rng.js';
import { normalise } from './text.js';

export const Phase = Object.freeze({
  ASKING: 'asking',
  CONFIRM: 'confirm',
  BLUFF: 'bluff',
  ROUND_WON: 'roundWon',
  GAME_OVER: 'gameOver',
});

const YES = new Set(['y', 'yes', 'yeah', 'yep', 'yup', 'aye', 'ok', 'okay', 'sure', 'correct', 'right', 'indeed']);
const NO = new Set(['n', 'no', 'nope', 'nah', 'nay', 'wrong', 'negative']);
const REAL = new Set(['r', 'real', 'e', 'exists', 'exist', 'genuine', 'true', 'y', 'yes', '1', 'it exists', 'buy', 'buy it']);
const INVENTED = new Set(['i', 'invented', 'fake', 'f', 'false', 'n', 'no', '2', 'made up', 'imaginary', 'bogus', 'it doesnt exist']);
const QUIT = new Set(['quit', 'give up', 'i give up', 'surrender', 'leave', 'exit', 'walk out', 'i quit']);

const ECHO_LIMIT = 24;

export class Game {
  /**
   * @param {object} bundle { config, items, categories, excuses, excuseParts, offers, lines }
   * @param {{rng?: () => number}} options
   */
  constructor(bundle, { rng = defaultRng } = {}) {
    this.config = bundle.config;
    this.rng = rng;
    this.bundle = bundle;
    this.matcher = new Matcher(bundle.items, bundle.categories ?? []);
    this.excuses = new ExcusePicker(bundle.excuses, bundle.excuseParts, rng, {
      itemSpecificChance: bundle.config.excuses?.itemSpecificChance,
    });
    this.bluffs = new BluffDirector(bundle.offers ?? [], bundle.config.bluff, rng);
    this.lines = new LinePicker(bundle.lines, rng);
    this.reset();
  }

  reset() {
    this.excuses.reset();
    this.bluffs.reset();
    this.lines.reset();
    this.round = 1;
    this.count = 0;
    this.score = 0;
    this.roundsCleared = 0;
    this.requested = [];
    this.requestedIds = new Set();
    this.phase = Phase.ASKING;
    this.pendingItem = null;
    this.pendingOffer = null;
    this.started = false;
  }

  requiredFor(round) {
    return this.config.rounds.start + (round - 1) * this.config.rounds.step;
  }

  get required() {
    return this.requiredFor(this.round);
  }

  /** Distinct items needed to clear rounds 1..round (275 for round 10 with 5/step 5). */
  cumulativeRequired(round) {
    let total = 0;
    for (let r = 1; r <= round; r += 1) total += this.requiredFor(r);
    return total;
  }

  /** Round number whose completion triggers the kill screen, or null when the shop has no cap. */
  get killRound() {
    return this.config.rounds.killScreen ?? null;
  }

  get isFinalRound() {
    return this.killRound !== null && this.round >= this.killRound;
  }

  /** How far gone the shopkeeper is, 1 (dry) to 4 (bleakest): blends the round's progress with the whole game's. */
  get level() {
    const cfg = this.config.excuses ?? {};
    return levelForProgress(this.count, this.required, cfg.levelThresholds, {
      round: this.round,
      totalRounds: this.killRound ?? cfg.rampRounds ?? 10,
      withinRoundWeight: cfg.withinRoundWeight,
    });
  }

  snapshot() {
    return {
      phase: this.phase,
      round: this.round,
      required: this.required,
      finalRound: this.isFinalRound,
      level: this.level,
      count: this.count,
      score: this.score,
      roundsCleared: this.roundsCleared,
      requested: this.requested.map((r) => ({ ...r })),
      pendingSuggestion: this.pendingItem ? this.pendingItem.name : null,
      offer: this.pendingOffer ? { id: this.pendingOffer.id, name: this.pendingOffer.name, pitch: this.pendingOffer.pitch } : null,
    };
  }

  #result(events) {
    return { events, state: this.snapshot() };
  }

  #say(key, vars = {}, who = 'monger', kind = key.split('.')[0]) {
    return { type: 'say', who, kind, text: this.lines.line(key, vars, this.level) };
  }

  #prompt(kind, text = '') {
    return { type: 'prompt', kind, text };
  }

  #askPrompt() {
    return this.#prompt('ask', this.lines.line('ask', {}, this.level));
  }

  start() {
    this.reset();
    this.started = true;
    this.bluffs.startRound();
    const vars = { shop: this.config.name, monger: this.config.monger.name };
    return this.#result([
      this.#say('greeting', vars),
      this.#say('roundIntro', { round: this.round, required: this.required }),
      this.#askPrompt(),
    ]);
  }

  /** Main entry point: feed whatever the player typed. */
  submit(text) {
    const raw = String(text ?? '');
    if (this.phase === Phase.GAME_OVER) return this.#result([]);
    if (QUIT.has(normalise(raw))) return this.#result(this.#finish('walkout'));
    switch (this.phase) {
      case Phase.ASKING:
        return this.#result(this.#handleRequest(raw));
      case Phase.CONFIRM:
        return this.#result(this.#handleConfirm(raw));
      case Phase.BLUFF:
        return this.#result(this.#handleBluffText(raw));
      case Phase.ROUND_WON:
        return this.advance();
      default:
        return this.#result([]);
    }
  }

  #handleRequest(raw) {
    const echo = raw.trim().slice(0, ECHO_LIMIT);
    const m = this.matcher.match(raw, this.requestedIds);
    switch (m.status) {
      case MatchStatus.EMPTY:
        return [];
      case MatchStatus.UNKNOWN:
        return [this.#say('unknown', { input: echo }), this.#askPrompt()];
      case MatchStatus.CATEGORY:
        return [this.#say('category', { input: echo }), this.#askPrompt()];
      case MatchStatus.REPEAT: {
        const penalty = this.config.scoring.repeatPenalty ?? 0;
        if (penalty > 0) this.score = Math.max(0, this.score - penalty);
        return [this.#say('repeat', { item: m.item.name }), this.#askPrompt()];
      }
      case MatchStatus.CONFIRM:
        this.phase = Phase.CONFIRM;
        this.pendingItem = m.item;
        return [this.#say('confirm', { input: echo, suggestion: m.item.name }), this.#prompt('confirm')];
      case MatchStatus.MATCH:
        return this.#accept(m.item);
      default:
        return [];
    }
  }

  #handleConfirm(raw) {
    const word = normalise(raw);
    if (YES.has(word)) {
      const item = this.pendingItem;
      this.pendingItem = null;
      this.phase = Phase.ASKING;
      return this.#accept(item);
    }
    if (NO.has(word)) {
      this.pendingItem = null;
      this.phase = Phase.ASKING;
      return [this.#say('confirmNo'), this.#askPrompt()];
    }
    return [this.#say('confirm', { input: raw.trim().slice(0, ECHO_LIMIT), suggestion: this.pendingItem.name }), this.#prompt('confirm')];
  }

  #handleBluffText(raw) {
    const word = normalise(raw);
    if (REAL.has(word)) return this.#resolveBluff(BluffChoice.REAL);
    if (INVENTED.has(word)) return this.#resolveBluff(BluffChoice.INVENTED);
    return [this.#prompt('bluff', this.lines.line('bluffPrompt'))];
  }

  /** For UIs with buttons: answer a bluff directly with BluffChoice.REAL / INVENTED. */
  answerBluff(choice) {
    if (this.phase !== Phase.BLUFF) return this.#result([]);
    return this.#result(this.#resolveBluff(choice));
  }

  /** For UIs with buttons: answer a "did you mean...?" prompt. */
  answerConfirm(yes) {
    if (this.phase !== Phase.CONFIRM) return this.#result([]);
    return this.#result(this.#handleConfirm(yes ? 'yes' : 'no'));
  }

  /** Move on after a round is won. Clearing the final round crashes the game instead of starting another. */
  advance() {
    if (this.phase !== Phase.ROUND_WON) return this.#result([]);
    if (this.isFinalRound) return this.#result(this.#killScreen());
    this.round += 1;
    this.count = 0;
    this.phase = Phase.ASKING;
    this.bluffs.startRound();
    return this.#result([this.#say('roundIntro', { round: this.round, required: this.required }), this.#askPrompt()]);
  }

  /** The player walks out of the shop. */
  quit() {
    if (this.phase === Phase.GAME_OVER) return this.#result([]);
    return this.#result(this.#finish('walkout'));
  }

  #accept(item) {
    this.requested.push({ id: item.id, name: item.name, tier: item.tier, round: this.round });
    this.requestedIds.add(item.id);
    this.count += 1;
    if (this.count >= this.required) return this.#completeRound(item, 'sold');

    this.bluffs.noteRequest();
    const level = this.level;
    const excuse = this.excuses.next({ item, level });
    if (excuse.kind === ExcuseKind.GIVE_UP) return this.#completeRound(item, 'giveUp');

    const events = [
      {
        type: 'say',
        who: 'monger',
        kind: 'excuse',
        text: excuse.text,
        meta: { id: excuse.id, premise: excuse.premise, source: excuse.kind, level: excuse.level },
      },
    ];
    const offerState = { requestIndex: this.count, required: this.required, requestedIds: this.requestedIds };
    if (this.bluffs.shouldOffer(offerState)) {
      const offer = this.bluffs.takeOffer(this.requestedIds);
      if (offer) {
        this.pendingOffer = offer;
        this.phase = Phase.BLUFF;
        events.push(this.#say('bluffIntro'));
        events.push({ type: 'offer', id: offer.id, name: offer.name, text: offer.pitch });
        events.push(this.#prompt('bluff', this.lines.line('bluffPrompt')));
        return events;
      }
    }
    events.push(this.#askPrompt());
    return events;
  }

  #completeRound(item, how) {
    const s = scoreRoundComplete({ round: this.round, tier: item.tier }, this.config.scoring);
    this.score += s.total;
    this.roundsCleared += 1;
    this.phase = Phase.ROUND_WON;
    // from level 4 the sale lines switch to the bleaker set, when the shop has one
    const bleak = this.level >= 4 && this.bundle.lines?.soldDark?.[item.tier]?.length > 0;
    const saleKey = how === 'giveUp' ? 'giveUp' : `${bleak ? 'soldDark' : 'sold'}.${item.tier}`;
    return [
      this.#say(saleKey, { item: item.name }, 'monger', 'sold'),
      { type: 'roundWon', how, round: this.round, item: item.name, tier: item.tier, base: s.base, bonus: s.bonus, points: s.total, final: this.isFinalRound },
      this.#say('roundWon', { round: this.round, item: item.name, points: s.total }, 'narrator'),
      this.#prompt('continue'),
    ];
  }

  #resolveBluff(choice) {
    const offer = this.pendingOffer;
    this.pendingOffer = null;
    const { correct, real } = BluffDirector.resolve(offer, choice);
    const reveal = {
      type: 'reveal',
      name: offer.name,
      real,
      correct,
      choice,
      explanation: offer.explanation,
      sources: offer.sources ?? [],
    };
    if (!correct) {
      return [reveal, this.#say('bluffLose', { name: offer.name }), ...this.#finish('bluff')];
    }
    const s = scoreBluffWin({ round: this.round }, this.config.scoring);
    this.score += s.total;
    this.roundsCleared += 1;
    this.phase = Phase.ROUND_WON;
    if (real && offer.cheeseId && !this.requestedIds.has(offer.cheeseId)) {
      const item = this.matcher.byId.get(offer.cheeseId);
      this.requested.push({ id: offer.cheeseId, name: item?.name ?? offer.name, tier: item?.tier ?? 3, round: this.round, bluff: true });
      this.requestedIds.add(offer.cheeseId);
    }
    return [
      reveal,
      this.#say('bluffWin', { name: offer.name }),
      { type: 'roundWon', how: 'bluff', round: this.round, item: offer.name, tier: null, base: s.base, bonus: s.bonus, points: s.total, final: this.isFinalRound },
      this.#say('roundWon', { round: this.round, item: offer.name, points: s.total }, 'narrator'),
      this.#prompt('continue'),
    ];
  }

  #finish(reason) {
    this.phase = Phase.GAME_OVER;
    this.pendingItem = null;
    this.pendingOffer = null;
    return [
      { type: 'gameOver', reason, score: this.score, roundsCleared: this.roundsCleared, named: this.requested.length },
      this.#say('gameOver', { score: this.score, rounds: this.roundsCleared }),
      this.#prompt('gameOver'),
    ];
  }

  /** The game "breaks": the UI plays the glitch sequence, then shows the game-over screen. */
  #killScreen() {
    this.phase = Phase.GAME_OVER;
    this.pendingItem = null;
    this.pendingOffer = null;
    const summary = { score: this.score, roundsCleared: this.roundsCleared, named: this.requested.length };
    return [
      { type: 'killScreen', round: this.round, total: this.cumulativeRequired(this.round), ...summary },
      { type: 'gameOver', reason: 'killscreen', ...summary },
      this.#prompt('gameOver'),
    ];
  }
}

// The game state machine. Pure logic: no DOM, no timers. The UI feeds it text and renders the events it returns.
import { Matcher, MatchStatus } from './matcher.js';
import { ExcusePicker, ExcuseKind, levelForProgress } from './excuses.js';
import { BluffDirector, BluffChoice } from './bluff.js';
import { BonusDirector, CHOICE_LETTERS } from './bonus.js';
import { ErrandDirector } from './errand.js';
import { MazeDirector } from './maze-trip.js';
import { pickRarePrize } from './bonus.js';
import { pickBoard } from './board.js';
import { LinePicker } from './lines.js';
import { requiredForRound, raiseTierAt } from './rounds.js';
import { scoreRoundComplete, scoreBluffWin, scoreBonusWin, scoreErrandWin, scoreMazeWin, scoreCrumbs } from './scoring.js';
import { defaultRng } from './rng.js';
import { normalise } from './text.js';

export const Phase = Object.freeze({
  ASKING: 'asking',
  CONFIRM: 'confirm',
  BLUFF: 'bluff',
  BONUS: 'bonus',
  ROUND_WON: 'roundWon',
  ERRAND: 'errand',
  ERRAND_WON: 'errandWon',
  MAZE: 'maze',
  MAZE_WON: 'mazeWon',
  GAME_OVER: 'gameOver',
});

const YES = new Set(['y', 'yes', 'yeah', 'yep', 'yup', 'aye', 'ok', 'okay', 'sure', 'correct', 'right', 'indeed']);
const NO = new Set(['n', 'no', 'nope', 'nah', 'nay', 'wrong', 'negative']);
// The offer is a question about buying the cheese: "yes" takes it (BluffChoice.REAL) and "no" refuses it (INVENTED).
// The older "real" / "invented" wording is still understood.
const BUY = new Set([...YES, 'buy', 'buy it', 'ill buy it', 'ill take it', 'take it', 'i will', 'i would', 'please', '1', 'r', 'real', 'exists', 'it exists', 'genuine', 'true']);
const REFUSE = new Set([...NO, 'no thanks', 'no thank you', 'pass', 'ill pass', 'not today', 'i wont', 'i would not', 'i dont think so', '2', 'i', 'invented', 'fake', 'false', 'made up', 'imaginary', 'bogus', 'it doesnt exist']);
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
    this.petHates = new Map((bundle.config.petHates ?? []).map((h) => [h.id, h]));
    this.matcher = new Matcher(bundle.items, bundle.categories ?? [], [...this.petHates.values()]);
    this.excuses = new ExcusePicker(bundle.excuses, bundle.excuseParts, rng, {
      itemSpecificChance: bundle.config.excuses?.itemSpecificChance,
    });
    this.bluffs = new BluffDirector(bundle.offers ?? [], bundle.config.bluff, rng);
    this.bonus = new BonusDirector(bundle.config.bonus, bundle.bonus?.themes, bundle.riddles, rng);
    this.errands = new ErrandDirector(bundle.errands ?? [], rng, { itemSpecificChance: bundle.config.excuses?.itemSpecificChance });
    this.mazes = new MazeDirector(bundle.mazes ?? [], rng);
    this.lines = new LinePicker(bundle.lines, rng);
    this.reset();
  }

  reset() {
    this.excuses.reset();
    this.bluffs.reset();
    this.bonus.reset();
    this.errands.reset();
    this.mazes.reset();
    this.errand = null;
    this.maze = null;
    this.mazeRun = null;
    this.mazePrize = null;
    this.fight = null;
    this.lines.reset();
    this.round = 1;
    this.count = 0;
    this.score = 0;
    this.roundsCleared = 0;
    this.requested = [];
    this.requestedIds = new Set();
    this.basket = [];
    this.petHateStrikes = new Map();
    this.petHateBoards = new Map(); // hate id -> the notice board pinned up for this game, so every showing agrees
    this.phase = Phase.ASKING;
    this.pendingItem = null;
    this.pendingOffer = null;
    this.started = false;
  }

  requiredFor(round) {
    return requiredForRound(this.config.rounds, round);
  }

  get required() {
    return this.requiredFor(this.round);
  }

  /** Distinct items needed to clear rounds 1..round (137 for round 20 in the cheese shop). */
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
    const totalRounds = this.killRound ?? cfg.rampRounds ?? 10;
    // an errand happens between rounds, so its keeper is as far gone as the round about to start
    if (this.errand) {
      return levelForProgress(this.errand.count, this.errand.required, cfg.levelThresholds, {
        round: this.round + 1,
        totalRounds,
        withinRoundWeight: cfg.withinRoundWeight,
      });
    }
    return levelForProgress(this.count, this.required, cfg.levelThresholds, {
      round: this.round,
      totalRounds,
      withinRoundWeight: cfg.withinRoundWeight,
    });
  }

  snapshot() {
    const errand = this.errand;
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
      basket: this.basket.map((b) => ({ ...b })),
      pendingSuggestion: this.pendingItem ? this.pendingItem.name : null,
      offer: this.pendingOffer ? { id: this.pendingOffer.id, name: this.pendingOffer.name, pitch: this.pendingOffer.pitch } : null,
      bonus: this.phase === Phase.BONUS && this.fight ? this.fight.view : null,
      errand: errand
        ? {
            id: errand.id,
            label: errand.label,
            noun: errand.noun,
            keeper: errand.theme.keeper,
            count: errand.count,
            required: errand.required,
            requested: errand.requested.map((r) => ({ ...r })),
          }
        : null,
      maze: this.maze && this.mazeRun
        ? {
            id: this.maze.id,
            label: this.maze.theme.label,
            lives: this.mazeRun.lives,
            maxLives: this.mazeRun.maxLives,
            crumbs: this.mazeRun.crumbsEaten,
            crumbsTotal: this.mazeRun.crumbsTotal,
            started: this.mazeRun.started,
          }
        : null,
    };
  }

  /** Per-round setup shared by the first round and every later one. */
  #beginRound() {
    this.bluffs.startRound();
    this.bonus.startRound(this.round, { required: this.required, final: this.isFinalRound });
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
    this.#beginRound();
    const vars = { shop: this.config.name, monger: this.config.monger.name };
    return this.#result([
      this.#say('greeting', vars),
      this.#say('roundIntro', { round: this.round, required: this.required }),
      this.#askPrompt(),
    ]);
  }

  /**
   * Begins a game already at a side trip (an errand id such as "wine", or the stockroom id or "maze"), so it can be tried
   * without playing up to it. Trips scheduled before it are marked done so the rest of the game carries on as normal.
   * Returns null for an unknown id.
   */
  startAtTrip(id) {
    const maze = this.mazes.trips.find((t) => t.id === id) ?? (id === 'maze' ? this.mazes.trips[0] : undefined);
    const errand = maze ? undefined : this.errands.errands.find((e) => e.id === id);
    const target = maze ?? errand;
    if (!target) return null;
    this.reset();
    this.started = true;
    this.round = target.afterRound;
    this.#beginRound();
    for (const other of [...this.errands.errands, ...this.mazes.trips]) {
      if (other !== target && other.afterRound <= target.afterRound) other.done = true;
    }
    return this.#result(maze ? this.#startMaze(maze) : this.#startErrand(errand));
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
      case Phase.BONUS:
        return this.#result(this.#handleRiddleText(raw));
      case Phase.ERRAND:
        return this.#result(this.#handleErrandRequest(raw));
      case Phase.ROUND_WON:
        return this.advance();
      case Phase.ERRAND_WON:
        return this.returnFromErrand();
      case Phase.MAZE_WON:
        return this.returnFromMaze();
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
      case MatchStatus.PET_HATE:
        return this.#petHate(this.petHates.get(m.id), echo);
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

  /**
   * A forbidden word. The first offence plays the hate's `warn` script and counts nothing; the second, anywhere
   * in the playthrough, plays its `out` script and ends the game with the hate's `ending`.
   * A script is a list of steps: { lines, who?, title?, pick?: 'one'|'all', scene?, cue? }.
   * A hate with a `board` also hands its story picture a notice board ({ title, names }) to draw beside the action.
   * An errand's hates work the same way, with the errand's own lines, catalogue and keeper (`who: "monger"` there
   * means the keeper of the shop the player is standing in).
   */
  #petHate(hate, echo, errand = null) {
    const strikes = (this.petHateStrikes.get(hate.id) ?? 0) + 1;
    this.petHateStrikes.set(hate.id, strikes);
    const fatal = strikes >= 2;
    const events = [{ type: 'petHate', id: hate.id, strike: fatal ? 2 : 1, mood: hate.mood ?? null }];
    const board = this.#boardFor(hate, errand);
    const lines = errand ? errand.lines : this.lines;
    let scene = null;
    for (const step of fatal ? hate.out : hate.warn) {
      scene = step.scene ?? null;
      const texts = step.pick === 'one' ? [lines.line(step.lines, { input: echo }, this.level)] : lines.sequence(step.lines, { input: echo }, this.level);
      const keeper = errand && (step.who ?? 'monger') === 'monger';
      for (const text of texts.filter(Boolean)) {
        events.push({
          type: 'say',
          who: keeper ? 'foe' : (step.who ?? 'monger'),
          title: keeper ? errand.theme.keeper : (step.title ?? null),
          kind: step.lines,
          text,
          scene,
          cue: step.cue ?? null,
          ...(board && scene ? { board } : {}),
        });
      }
    }
    if (fatal) return [...events, ...this.#finish(hate.ending, scene, board, errand)];
    return [...events, errand ? this.#errandAskPrompt() : this.#askPrompt()];
  }

  #boardFor(hate, errand = null) {
    if (!hate.board) return null;
    if (!this.petHateBoards.has(hate.id)) {
      const [items, requestedIds] = errand ? [errand.def.items, errand.ids] : [this.bundle.items, this.requestedIds];
      this.petHateBoards.set(hate.id, pickBoard(this.rng, hate.board, items, requestedIds));
    }
    return this.petHateBoards.get(hate.id);
  }

  #handleConfirm(raw) {
    const word = normalise(raw);
    if (YES.has(word)) {
      const item = this.pendingItem;
      this.pendingItem = null;
      if (this.errand) {
        this.phase = Phase.ERRAND;
        return this.#acceptErrand(item);
      }
      this.phase = Phase.ASKING;
      return this.#accept(item);
    }
    if (NO.has(word)) {
      this.pendingItem = null;
      if (this.errand) {
        this.phase = Phase.ERRAND;
        return [this.#errandSay('confirmNo'), this.#errandAskPrompt()];
      }
      this.phase = Phase.ASKING;
      return [this.#say('confirmNo'), this.#askPrompt()];
    }
    const vars = { input: raw.trim().slice(0, ECHO_LIMIT), suggestion: this.pendingItem.name };
    return [this.errand ? this.#errandSay('confirm', vars) : this.#say('confirm', vars), this.#prompt('confirm')];
  }

  #handleBluffText(raw) {
    const word = normalise(raw);
    if (BUY.has(word)) return this.#resolveBluff(BluffChoice.REAL);
    if (REFUSE.has(word)) return this.#resolveBluff(BluffChoice.INVENTED);
    return [this.#prompt('bluff', this.lines.line('bluffPrompt'))];
  }

  /** For UIs with buttons: answer a bluff directly with BluffChoice.REAL (yes, buy it) / INVENTED (no thanks). */
  answerBluff(choice) {
    if (this.phase !== Phase.BLUFF) return this.#result([]);
    return this.#result(this.#resolveBluff(choice));
  }

  /** For UIs with buttons: answer the current riddle with the index (0-3) of the chosen answer. */
  answerRiddle(index) {
    if (this.phase !== Phase.BONUS) return this.#result([]);
    return this.#result(this.#resolveRiddle(index));
  }

  /** For UIs with buttons: answer a "did you mean...?" prompt. */
  answerConfirm(yes) {
    if (this.phase !== Phase.CONFIRM) return this.#result([]);
    return this.#result(this.#handleConfirm(yes ? 'yes' : 'no'));
  }

  /**
   * Move on after a round is won. Clearing the final round crashes the game instead of starting another, and
   * clearing a round that an errand follows sends the player to that shop first.
   */
  advance() {
    if (this.phase !== Phase.ROUND_WON) return this.#result([]);
    if (this.isFinalRound) return this.#result(this.#killScreen());
    const errand = this.errands.dueAfter(this.round);
    if (errand) return this.#result(this.#startErrand(errand));
    const trip = this.mazes.dueAfter(this.round);
    if (trip) return this.#result(this.#startMaze(trip));
    return this.#result(this.#nextRound());
  }

  #nextRound() {
    this.round += 1;
    this.count = 0;
    this.phase = Phase.ASKING;
    this.#beginRound();
    // when the target jumps, the shopkeeper complains about it first
    const raise = raiseTierAt(this.config.rounds, this.round);
    const raiseVars = { round: this.round, required: this.required, before: this.requiredFor(this.round - 1) };
    const raised = raise ? this.lines.sequence(raise.raise, raiseVars).map((text) => ({ type: 'say', who: 'monger', kind: 'roundRaise', text })) : [];
    return [...raised, this.#say('roundIntro', { round: this.round, required: this.required }), this.#askPrompt()];
  }

  /** Mr Rindley refuses to go on until the player comes back with the errand's product. */
  #startErrand(errand) {
    this.errand = errand;
    this.phase = Phase.ERRAND;
    const send = errand.lines.sequence('send').map((text) => ({ type: 'say', who: 'monger', kind: 'errandSend', text }));
    const intro = errand.lines.sequence('intro').map((text) => ({ type: 'say', who: 'foe', title: errand.theme.keeper, kind: 'errandIntro', text }));
    return [
      ...send,
      { type: 'errandStart', id: errand.id, round: this.round, required: errand.required, theme: errand.view },
      { type: 'say', who: 'narrator', kind: 'errandArrive', text: errand.lines.line('arrive', {}, this.level) },
      ...intro,
      this.#errandAskPrompt(),
    ];
  }

  /** The player has the product: back to the cheese shop, and the next round. */
  returnFromErrand() {
    if (this.phase !== Phase.ERRAND_WON || !this.errand) return this.#result([]);
    const errand = this.errand;
    const item = errand.requested[errand.requested.length - 1];
    this.errand = null;
    return this.#result([
      { type: 'errandReturn', id: errand.id },
      { type: 'say', who: 'narrator', kind: 'errandBack', text: errand.lines.line('back', {}, this.level) },
      { type: 'say', who: 'monger', kind: 'errandWelcome', text: errand.lines.line('welcome', { item: item.name }, this.level) },
      ...this.#nextRound(),
    ]);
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
    if (this.bonus.shouldTrigger(this.count)) return this.#startBonus();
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
    const offerState = { round: this.round, requestIndex: this.count, required: this.required, requestedIds: this.requestedIds };
    if (!this.bonus.planned && this.bluffs.shouldOffer(offerState)) {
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

  /**
   * Puts a cheese the shop has actually handed over into the basket: the one sold at the end of a round,
   * a real special offer the player bought, or a duel prize. Each cleared round buys at most one.
   * An errand's product is bought too, tagged with the errand's id.
   * @param {'sold'|'bluff'|'bonus'|string} how
   */
  #buy(item, how) {
    this.basket.push({ id: item.id, name: item.name, tier: item.tier, round: this.round, how });
    return { type: 'bought', id: item.id, name: item.name, tier: item.tier, how, count: this.basket.length };
  }

  #bonusLine(key, vars = {}) {
    return this.bonus.line(this.fight.theme.id, key, vars, this.level);
  }

  #foeSay(key, vars = {}) {
    return { type: 'say', who: 'foe', title: this.fight.theme.foe, kind: key, text: this.#bonusLine(key, vars) };
  }

  #riddleEvent() {
    return { type: 'riddle', ...this.fight.view };
  }

  #riddlePrompt() {
    return this.#prompt('riddle', this.lines.line('riddlePrompt'));
  }

  /** Mr Rindley sends the player through the door to the other counter, where a lookalike waits. */
  #startBonus() {
    const { theme, fight } = this.bonus.begin();
    this.fight = fight;
    this.phase = Phase.BONUS;
    return [
      { type: 'say', who: 'monger', kind: 'bonusSend', text: this.#bonusLine('send') },
      { type: 'bonusStart', round: this.round, theme: { id: theme.id, name: theme.name, place: theme.place, foe: theme.foe, door: theme.door } },
      { type: 'say', who: 'narrator', kind: 'bonusArrive', text: this.#bonusLine('arrive') },
      this.#foeSay('intro'),
      this.#riddleEvent(),
      this.#riddlePrompt(),
    ];
  }

  #handleRiddleText(raw) {
    const word = normalise(raw);
    const letter = CHOICE_LETTERS.findIndex((l, i) => word === l.toLowerCase() || word === String(i + 1));
    const index = letter >= 0 ? letter : this.fight.view.choices.findIndex((c) => normalise(c) === word);
    if (index < 0) return [this.#riddlePrompt()];
    return this.#resolveRiddle(index);
  }

  #resolveRiddle(index) {
    const fight = this.fight;
    const pick = fight.view.choices[index];
    const r = fight.answer(index);
    if (!r) return [this.#riddlePrompt()];
    const events = [
      { type: 'riddleResult', correct: r.correct, choiceIndex: r.choiceIndex, correctIndex: r.correctIndex, answer: r.answer, explanation: r.explanation, hearts: r.hearts, foeHp: r.foeHp },
      this.#foeSay(r.correct ? 'hit' : 'miss', { answer: r.answer, pick }),
    ];
    if (r.result === 'won') return [...events, ...this.#winBonus()];
    if (r.result === 'lost') return [...events, ...this.#loseBonus()];
    events.push(this.#riddleEvent(), this.#riddlePrompt());
    return events;
  }

  #winBonus() {
    const fight = this.fight;
    const treasure = this.bonus.pickTreasure(fight.theme, this.bundle.items, this.requestedIds);
    const s = scoreBonusWin({ round: this.round, hearts: fight.hearts }, this.config.scoring);
    this.score += s.total;
    this.roundsCleared += 1;
    this.phase = Phase.ROUND_WON;
    if (treasure) {
      this.requested.push({ id: treasure.id, name: treasure.name, tier: treasure.tier, round: this.round, bonus: true });
      this.requestedIds.add(treasure.id);
    }
    const item = treasure?.name ?? 'nothing at all';
    return [
      this.#foeSay('win', { item, round: this.round, points: s.total, hearts: fight.hearts }),
      { type: 'bonusEnd', won: true, hearts: fight.hearts, treasure: treasure ? { id: treasure.id, name: treasure.name, tier: treasure.tier } : null },
      ...(treasure ? [this.#buy(treasure, 'bonus')] : []),
      { type: 'roundWon', how: 'bonus', round: this.round, item, tier: treasure?.tier ?? null, base: s.base, bonus: s.bonus, points: s.total, final: this.isFinalRound },
      this.#say('roundWon', { round: this.round, item, points: s.total }, 'narrator'),
      this.#prompt('continue'),
    ];
  }

  #loseBonus() {
    const events = [this.#foeSay('lose'), { type: 'bonusEnd', won: false, hearts: 0, treasure: null }];
    return [...events, ...this.#finish('bonus')];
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
      this.#buy(item, 'sold'),
      { type: 'roundWon', how, round: this.round, item: item.name, tier: item.tier, base: s.base, bonus: s.bonus, points: s.total, final: this.isFinalRound },
      this.#say('roundWon', { round: this.round, item: item.name, points: s.total }, 'narrator'),
      this.#prompt('continue'),
    ];
  }

  #errandSay(key, vars = {}) {
    const { lines, theme } = this.errand;
    return { type: 'say', who: 'foe', title: theme.keeper, kind: key.split('.')[0], text: lines.line(key, vars, this.level) };
  }

  #errandAskPrompt() {
    return this.#prompt('ask', this.errand.lines.line('ask', {}, this.level));
  }

  /** Same rules as the main shop, against the errand's own catalogue. Only a valid, new product uses up a go. */
  #handleErrandRequest(raw) {
    const errand = this.errand;
    const echo = raw.trim().slice(0, ECHO_LIMIT);
    const m = errand.matcher.match(raw, errand.ids);
    switch (m.status) {
      case MatchStatus.EMPTY:
        return [];
      case MatchStatus.UNKNOWN: {
        // naming a cheese in the wrong shop earns a jibe rather than a strike
        const cheese = this.matcher.match(raw, new Set());
        const wrongShop = [MatchStatus.MATCH, MatchStatus.CATEGORY, MatchStatus.PET_HATE].includes(cheese.status);
        return [this.#errandSay(wrongShop ? 'wrongProduct' : 'unknown', { input: echo }), this.#errandAskPrompt()];
      }
      case MatchStatus.CATEGORY: {
        const rant = errand.rants.get(m.topic);
        return rant ? this.#errandRant(rant, echo) : [this.#errandSay('category', { input: echo, examples: errand.suggest() }), this.#errandAskPrompt()];
      }
      case MatchStatus.PET_HATE:
        return this.#petHate(errand.petHates.get(m.id), echo, errand);
      case MatchStatus.REPEAT:
        return [this.#errandSay('repeat', { item: m.item.name }), this.#errandAskPrompt()];
      case MatchStatus.CONFIRM:
        this.phase = Phase.CONFIRM;
        this.pendingItem = m.item;
        return [this.#errandSay('confirm', { input: echo, suggestion: m.item.name }), this.#prompt('confirm')];
      case MatchStatus.MATCH:
        return this.#acceptErrand(m.item);
      default:
        return [];
    }
  }

  /**
   * The keeper's set piece about a family word ("red wine"). It costs the player nothing: the full rant plays the first
   * time, and any later ask gets one fresh line from the rant's `again` bank, so no line is ever repeated.
   */
  #errandRant(rant, echo) {
    const { errand } = this;
    const first = !errand.heardRants.has(rant.id);
    errand.heardRants.add(rant.id);
    const vars = { input: echo };
    const texts = first ? errand.lines.sequence(rant.lines, vars, this.level) : [errand.lines.line(rant.again, vars, this.level)];
    const kind = first ? rant.lines : rant.again;
    const says = texts.filter(Boolean).map((text) => ({ type: 'say', who: 'foe', title: errand.theme.keeper, kind, text }));
    return [...says, this.#errandAskPrompt()];
  }

  #acceptErrand(item) {
    const errand = this.errand;
    errand.requested.push({ id: item.id, name: item.name, tier: item.tier });
    errand.ids.add(item.id);
    errand.count += 1;
    if (errand.count >= errand.required) return this.#completeErrand(item);

    const excuse = errand.excuses.next({ item, level: this.level });
    if (excuse.kind === ExcuseKind.GIVE_UP) return this.#completeErrand(item);
    return [
      {
        ...this.#errandSay('excuse'),
        text: excuse.text,
        meta: { id: excuse.id, premise: excuse.premise, source: excuse.kind, level: excuse.level },
      },
      this.#errandAskPrompt(),
    ];
  }

  /** The keeper finally parts with the product. It goes in the basket, but it is not a cheese and not a round. */
  #completeErrand(item) {
    const errand = this.errand;
    const s = scoreErrandWin({ tier: item.tier }, this.config.scoring);
    this.score += s.total;
    errand.done = true;
    this.phase = Phase.ERRAND_WON;
    return [
      this.#errandSay(`sold.${item.tier}`, { item: item.name }),
      this.#buy(item, errand.id),
      { type: 'errandWon', id: errand.id, item: item.name, tier: item.tier, base: s.base, bonus: s.bonus, points: s.total },
      { type: 'say', who: 'narrator', kind: 'errandWon', text: errand.lines.line('won', { item: item.name, points: s.total }, this.level) },
      this.#prompt('return'),
    ];
  }

  /** Mr Rindley sends the player through the back door to fetch a cheese from the stockroom himself. */
  #startMaze(trip) {
    this.maze = trip;
    this.mazeRun = trip.begin();
    this.mazePrize = null;
    this.phase = Phase.MAZE;
    const send = trip.lines.sequence('send').map((text) => ({ type: 'say', who: 'monger', kind: 'mazeSend', text }));
    const intro = trip.lines.sequence('intro').map((text) => ({ type: 'say', who: 'narrator', kind: 'mazeIntro', text }));
    return [
      ...send,
      { type: 'mazeStart', id: trip.id, round: this.round, theme: trip.view },
      { type: 'say', who: 'narrator', kind: 'mazeArrive', text: trip.lines.line('arrive', {}, this.level) },
      ...intro,
      this.#prompt('maze'),
    ];
  }

  /** A direction is pressed (a Dir value). The maze waits for the first press before anything moves. */
  holdMaze(dir) {
    if (this.phase === Phase.MAZE) this.mazeRun?.hold(dir);
  }

  /** A direction is let go; the customer stops unless another one is still held. */
  releaseMaze(dir) {
    this.mazeRun?.release(dir);
  }

  /** Lets go of every direction (the game was paused or lost focus). */
  releaseMazeAll() {
    this.mazeRun?.releaseAll();
  }

  /**
   * Advance the maze by `ms`. The events are `mazeCrumb`, `mazeWarp` and `mazeCaught` as they happen and, once the run
   * ends, the closing script: `mazeEnd`, the narrator, the prize and `prompt('return')` for a win, or game over for a loss.
   */
  tickMaze(ms) {
    if (this.phase !== Phase.MAZE || !this.mazeRun) return this.#result([]);
    const run = this.mazeRun;
    const events = [];
    for (const e of run.update(ms)) {
      if (e.type === 'crumb') events.push({ type: 'mazeCrumb', eaten: e.eaten });
      if (e.type === 'warp') events.push({ type: 'mazeWarp', kind: e.kind, id: e.id, from: e.from, to: e.to });
      if (e.type === 'caught') {
        events.push({ type: 'mazeCaught', lives: e.lives, mouse: e.mouse, text: this.maze.lines.line('caught', { lives: e.lives }, this.level) });
      }
    }
    if (run.result === 'won') events.push(...this.#winMaze());
    else if (run.result === 'lost') events.push(...this.#loseMaze());
    return this.#result(events);
  }

  /** The cheese is in the player's hands: a rare one goes in the basket, but it is a prize and not a round. */
  #winMaze() {
    const trip = this.maze;
    const run = this.mazeRun;
    const prize = pickRarePrize(this.rng, trip.prizeIds, this.bundle.items, this.requestedIds);
    const s = scoreMazeWin({ tier: prize?.tier, lives: run.lives, crumbs: run.crumbsEaten }, this.config.scoring);
    this.score += s.total;
    trip.done = true;
    this.mazePrize = prize;
    this.phase = Phase.MAZE_WON;
    if (prize) {
      this.requested.push({ id: prize.id, name: prize.name, tier: prize.tier, round: this.round, maze: true });
      this.requestedIds.add(prize.id);
    }
    const item = prize?.name ?? 'nothing at all';
    return [
      { type: 'mazeEnd', won: true, lives: run.lives, crumbs: run.crumbsEaten, treasure: prize ? { id: prize.id, name: prize.name, tier: prize.tier } : null },
      { type: 'say', who: 'narrator', kind: 'mazeWon', text: trip.lines.line('won', { item, points: s.total, lives: run.lives, crumbs: run.crumbsEaten }, this.level) },
      ...(prize ? [this.#buy(prize, trip.id)] : []),
      { type: 'mazeWon', id: trip.id, item, tier: prize?.tier ?? null, base: s.base, bonus: s.bonus, points: s.total, lives: run.lives, crumbs: run.crumbsEaten },
      this.#prompt('return'),
    ];
  }

  /** The mice have the customer: out of the stockroom, out of the shop, game over. Crumbs still count. */
  #loseMaze() {
    const trip = this.maze;
    const crumbs = this.mazeRun.crumbsEaten;
    const points = scoreCrumbs(crumbs, this.config.scoring);
    this.score += points;
    return [
      { type: 'mazeEnd', won: false, lives: 0, crumbs, points, treasure: null },
      { type: 'say', who: 'narrator', kind: 'mazeLose', text: trip.lines.line('lose', { crumbs, points }, this.level) },
      ...this.#finish('maze'),
    ];
  }

  /** The cheese is in the basket: back to the cheese shop, and the next round. */
  returnFromMaze() {
    if (this.phase !== Phase.MAZE_WON || !this.maze) return this.#result([]);
    const trip = this.maze;
    const item = this.mazePrize?.name ?? 'nothing at all';
    this.maze = null;
    this.mazeRun = null;
    this.mazePrize = null;
    return this.#result([
      { type: 'mazeReturn', id: trip.id },
      { type: 'say', who: 'narrator', kind: 'mazeBack', text: trip.lines.line('back', {}, this.level) },
      { type: 'say', who: 'monger', kind: 'mazeWelcome', text: trip.lines.line('welcome', { item }, this.level) },
      ...this.#nextRound(),
    ]);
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
    const saidYes = choice === BluffChoice.REAL;
    if (!correct) {
      // a refused real cheese is ignorance, a bought invented one is gullibility: either way he has a rant ready
      return [
        reveal,
        this.#say(saidYes ? 'bluffDuped' : 'bluffRefused', { name: offer.name }),
        this.#say('bluffRant', { name: offer.name }),
        ...this.#finish('bluff'),
      ];
    }
    const s = scoreBluffWin({ round: this.round }, this.config.scoring);
    this.score += s.total;
    this.roundsCleared += 1;
    this.phase = Phase.ROUND_WON;
    let bought = null;
    if (real && offer.cheeseId) {
      const item = this.matcher.byId.get(offer.cheeseId) ?? { id: offer.cheeseId, name: offer.name, tier: 3 };
      if (!this.requestedIds.has(item.id)) {
        this.requested.push({ id: item.id, name: item.name, tier: item.tier, round: this.round, bluff: true });
        this.requestedIds.add(item.id);
      }
      bought = this.#buy(item, 'bluff');
    }
    return [
      reveal,
      this.#say(real ? 'bluffBuy' : 'bluffSpot', { name: offer.name }),
      ...(bought ? [bought] : []),
      { type: 'roundWon', how: 'bluff', round: this.round, item: offer.name, tier: null, base: s.base, bonus: s.bonus, points: s.total, final: this.isFinalRound },
      this.#say('roundWon', { round: this.round, item: offer.name, points: s.total }, 'narrator'),
      this.#prompt('continue'),
    ];
  }

  /**
   * `scene` keeps the closing line inside a vignette (such as the cage) when the game ends there, `board` and all.
   * `speaker` is the errand whose keeper has the last word, when the game ends inside one.
   */
  #finish(reason, scene = null, board = null, speaker = null) {
    this.phase = Phase.GAME_OVER;
    // the errand stays on the books while its keeper has the last word, so the side panel still shows the run
    if (!speaker) this.errand = null;
    this.maze = null;
    this.mazeRun = null;
    this.fight = null;
    this.pendingItem = null;
    this.pendingOffer = null;
    const vars = { score: this.score, rounds: this.roundsCleared };
    const closing = speaker?.def.lines?.gameOver
      ? { type: 'say', who: 'foe', title: speaker.theme.keeper, kind: 'gameOver', text: speaker.lines.line('gameOver', vars, this.level) }
      : this.#say('gameOver', vars);
    return [
      { type: 'gameOver', reason, score: this.score, roundsCleared: this.roundsCleared, named: this.requested.length, bought: this.basket.length },
      { ...closing, scene, ...(board && scene ? { board } : {}) },
      this.#prompt('gameOver'),
    ];
  }

  /** The game "breaks": the UI plays the glitch sequence, then shows the game-over screen. */
  #killScreen() {
    this.phase = Phase.GAME_OVER;
    this.errand = null;
    this.pendingItem = null;
    this.pendingOffer = null;
    const summary = { score: this.score, roundsCleared: this.roundsCleared, named: this.requested.length, bought: this.basket.length };
    return [
      { type: 'killScreen', round: this.round, total: this.cumulativeRequired(this.round), ...summary },
      { type: 'gameOver', reason: 'killscreen', ...summary },
      this.#prompt('gameOver'),
    ];
  }
}

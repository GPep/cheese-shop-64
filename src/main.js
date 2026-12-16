// Browser entry point: loads a shop's data, runs the Game core and renders it as a 320x200 retro screen.
import { Game, Phase } from './core/game.js';
import { mulberry32, defaultRng } from './core/rng.js';
import { browserReader, loadShop, loadShopIndex } from './data/loader.js';
import { Screen } from './render/screen.js';
import { C, SCREEN_W, SCREEN_H } from './render/palette.js';
import { createScene } from './scenes/index.js';
import { createBonusScene } from './scenes/bonus-scenes.js';
import { createErrandScene } from './scenes/errand-scenes.js';
import { createStockroomScene } from './scenes/stockroom-scene.js';
import { createVignette } from './scenes/vignettes.js';
import { createWalk, drawLoading, walkCues, skipTarget, walkEnd, T as WALK_T } from './scenes/walk.js';
import { Sfx } from './audio/sfx.js';
import { Dialogue } from './ui/dialogue.js';
import { LAYOUT } from './ui/layout.js';
import { drawPanel, drawPopups, drawEntry, drawHints, drawHelp, drawList, drawScores, listPageCount, LIST_TOGGLE_HIT } from './ui/hud.js';
import { DUEL_LAYOUT, drawDuelPanel, drawRiddleChoices } from './ui/bonus-hud.js';
import { drawTitle, drawGameOver } from './ui/screens.js';
import { titleBanner } from './ui/ticker.js';
import { TipPicker } from './core/tips.js';
import { MazeView, MAZE_HINT, MAZE_HINT_START, touchDirections } from './ui/maze-view.js';
import { Dir } from './core/maze.js';
import { buildScript, drawKillScreen, cuesCrossed, skipAction, errorText, T as KILL_T } from './ui/killscreen.js';
import { HighScoreStore, MAX_NAME } from './core/highscores.js';

const SCORES_KEY = 'cheeseShop64.scores';
const QUIT_ARM_MS = 3000;
const MAZE_KEYS = {
  ArrowUp: Dir.N, w: Dir.N, ArrowRight: Dir.E, d: Dir.E, ArrowDown: Dir.S, s: Dir.S, ArrowLeft: Dir.W, a: Dir.W,
};

const HELP_BASE_EXTRAS = ['Yellow = popular. TAB = list/basket.', 'F2 = sound. F3 = high scores.'];

/** The sound cue for a line, by the `kind` the game gives it. */
const SAY_CUES = {
  excuse: 'refuse',
  unknown: 'error',
  category: 'error',
  repeat: 'error',
  wrongProduct: 'error',
  confirm: 'question',
  bluffIntro: 'alert',
  roundRaise: 'alert',
  bonusSend: 'question',
  bonusArrive: 'door',
  intro: 'alert',
  errandSend: 'question',
  errandArrive: 'door',
  errandIntro: 'alert',
  mazeSend: 'question',
  mazeArrive: 'door',
  mazeIntro: 'alert',
};

/** The duel line names the scheduled rounds from the shop data, so it never goes stale. */
function helpExtras({ config, mazes = [] }) {
  const rounds = (config.bonus?.schedule ?? []).map((s) => s.round).join(', ');
  const line = rounds ? `Duel rounds ${rounds}: A-D or tap.` : '';
  const extras = [...HELP_BASE_EXTRAS, line.length <= 36 && line ? line : 'Duels: press A-D, 1-4 or tap.'];
  if (mazes.length) extras.push('Maze: hold arrows/WASD. P=pause.');
  return extras;
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function prefersReducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

class App {
  constructor({ canvas, entry, srLog, bundle, seed, startAt = null }) {
    this.canvas = canvas;
    this.entry = entry;
    this.srLog = srLog;
    this.bundle = bundle;
    this.seed = seed;
    this.startAt = startAt; // ?start=maze (or an errand id): a practice game that begins at that side trip and skips the high scores
    this.screen = new Screen(canvas);
    this.scene = createScene(bundle.config.scene);
    this.sfx = new Sfx();
    this.dialogue = new Dialogue({ cols: 37, rows: 6 });
    this.mongerTitle = bundle.config.monger.name.toUpperCase();
    this.scores = new HighScoreStore(safeStorage(), { key: `${SCORES_KEY}.${bundle.config.id}` });
    this.entryMaxLength = entry.maxLength;
    // tips get their own random stream so a seeded game plays out the same with or without them
    this.tips = new TipPicker(bundle.tips ?? null, seed !== null ? mulberry32(seed + 9999) : defaultRng);
    this.titleTip = null; // { text, t0 } the tip the title screen is scrolling or paging through

    this.mode = 'title'; // title | play | walk | maze | killscreen | gameover
    this.overlay = null; // null | help | list | scores
    this.listPage = 0;
    this.listView = 'asked'; // asked | basket, the two pages of the TAB overlay
    this.scoreHighlight = null;
    this.game = null;
    this.state = null;
    this.promptKind = 'ask';
    this.finalResult = null;
    this.kill = null; // { t0, last, script } while the kill screen plays
    this.pendingTrip = null; // { kind: 'duel' | 'errand' | 'return', theme, beats, prompt } held back while the player travels to another shop
    this.walk = null; // { t0, last, theme, scene, reduced } during the walk and loading screen
    this.duel = null; // { theme, scene } while a riddle duel is on screen
    this.errandView = null; // { theme, scene } while the player is in the wine merchant's, the bakery or the stockroom
    this.mazeView = null; // the MazeView while the stockroom maze is on screen
    this.mazeCaption = null; // { text, until } the line shown while the player recovers from a mouse
    this.touch = null; // { id, x, y } the finger or mouse button held down in the maze, in canvas pixels
    this.touchHeld = []; // the directions the touch is holding
    this.suppressClickUntil = 0;
    this.hurt = null; // { who: 'foe' | 'player', at } for the hit flash after a riddle
    this.rank = null; // table position earned by the game that just ended
    this.nameEntry = null; // { score, rounds, named } while the player types their name
    this.popups = [];
    this.hits = [];
    this.time = 0;
    this.lastTs = 0;
    this.quitArmedUntil = 0;
    this.justAddedUntil = 0;
    this.justBoughtUntil = 0;
    this.boughtPending = false; // a duel prize waits for the shop panel to come back before it flashes
    this.hateMood = null; // Mr Rindley's mood while a pet-hate rant or story is playing
    this.fatalHate = null; // id of the pet hate that ended the game
    this.vignettes = new Map(); // story pictures, built on first use
    this.viewId = null; // the story picture on screen, if any
    this.viewStart = 0;
    this.mood = 'calm';
  }

  /** The story picture for an id (see scenes/vignettes.js), or null when there is none. */
  vignette(id) {
    if (!id) return null;
    if (!this.vignettes.has(id)) this.vignettes.set(id, createVignette(id));
    return this.vignettes.get(id);
  }

  start() {
    this.bind();
    this.fit();
    requestAnimationFrame((ts) => this.frame(ts));
  }

  // ---------------------------------------------------------------- game flow

  newGame() {
    const rng = this.seed !== null ? mulberry32(this.seed + (this.gamesStarted = (this.gamesStarted ?? 0) + 1)) : defaultRng;
    this.game = new Game(this.bundle, { rng });
    this.mode = 'play';
    this.overlay = null;
    this.popups = [];
    this.finalResult = null;
    this.fatalHate = null;
    this.hateMood = null;
    this.viewId = null;
    this.kill = null;
    this.endDuel();
    this.errandView = null;
    this.mazeView = null;
    this.mazeCaption = null;
    this.boughtPending = false;
    this.justBoughtUntil = 0;
    this.pendingTrip = null;
    this.walk = null;
    this.rank = null;
    this.nameEntry = null;
    this.entry.maxLength = this.entryMaxLength;
    this.entry.disabled = false;
    this.entry.value = '';
    this.entry.focus({ preventScroll: true });
    this.sfx.start();
    this.apply((this.startAt && this.game.startAtTrip(this.startAt)) || this.game.start());
  }

  /** Turns a Game result into dialogue beats, sounds and HUD state. */
  apply(result) {
    const { events, state } = result;
    const previousCount = this.state?.requested.length ?? 0;
    const previousErrandCount = this.state?.errand?.requested.length ?? 0;
    this.state = state;
    if (this.duel && state.bonus) this.duel.fight = state.bonus;
    if (state.requested.length > previousCount || (state.errand && state.errand.requested.length > previousErrandCount)) this.justAddedUntil = this.time + 1200;
    this.hateMood = events.find((e) => e.type === 'petHate' && e.strike === 1)?.mood ?? null;
    this.updateMood();
    if (!events.length) return;

    const beats = [];
    let prompt = null;
    let nextCue = null;
    let killEvent = null;
    let trip = null;
    let splitAt = 0;
    let prevView = null;
    for (const e of events) {
      switch (e.type) {
        case 'say': {
          const isFoe = e.who === 'foe' || e.who === 'other';
          const beat = {
            title: e.who === 'monger' ? this.mongerTitle : isFoe ? e.title : null,
            tone: e.who === 'narrator' ? 'narrator' : isFoe ? 'foe' : 'monger',
            text: e.text,
            view: e.scene ?? null,
            board: e.board ?? null,
            cue: nextCue ?? e.cue ?? null,
          };
          nextCue = null;
          if (!beat.cue) {
            beat.cue = SAY_CUES[e.kind] ?? null;
          }
          if (!beat.cue && beat.view && beat.view !== prevView) beat.cue = 'clang';
          prevView = beat.view;
          if (e.kind === 'gameOver') beat.cue = 'gameOver';
          beats.push(beat);
          break;
        }
        case 'bonusStart':
          trip = { kind: 'duel', id: 'duel', theme: e.theme };
          splitAt = beats.length;
          break;
        case 'errandStart':
          trip = { kind: 'errand', id: e.id, theme: e.theme };
          splitAt = beats.length;
          break;
        case 'errandReturn':
        case 'mazeReturn':
          trip = { kind: 'return', id: 'shop', theme: { id: 'shop', place: this.bundle.config.title } };
          splitAt = beats.length;
          break;
        case 'mazeStart':
          trip = { kind: 'maze', id: e.id, theme: e.theme };
          splitAt = beats.length;
          break;
        case 'mazeEnd':
          nextCue = e.won ? 'roundWon' : 'wrong';
          break;
        case 'riddle':
          beats.push({
            title: `RIDDLE ${e.number}`,
            tone: 'offer',
            text: e.question,
            sr: `${e.question} ${e.choices.map((c, i) => `${'ABCD'[i]}: ${c}.`).join(' ')}`,
            cue: 'question',
          });
          break;
        case 'riddleResult':
          this.hurt = { who: e.correct ? 'foe' : 'player', at: this.time };
          if (this.duel) this.duel.fight = { ...this.duel.fight, hearts: e.hearts, foeHp: e.foeHp };
          beats.push({
            title: e.correct ? 'CORRECT!' : 'WRONG!',
            tone: e.correct ? 'good' : 'bad',
            text: e.explanation,
            cue: e.correct ? 'correct' : 'wrong',
          });
          break;
        case 'offer':
          beats.push({ title: 'SPECIAL OFFER', tone: 'offer', text: e.text, cue: null });
          break;
        case 'reveal': {
          const bought = e.choice === 'real';
          const title = e.correct ? (bought ? 'SOLD!' : 'WELL SPOTTED!') : bought ? 'YOU WERE CONNED!' : 'YOU MISSED OUT!';
          beats.push({
            title,
            tone: e.correct ? 'good' : 'bad',
            header: `${e.name.toUpperCase()} IS ${e.real ? 'REAL' : 'INVENTED'}`,
            headerColor: C.WHITE,
            text: e.explanation.replace(/^(real|invented)!\s*/i, ''),
            cue: e.correct ? 'correct' : 'wrong',
          });
          break;
        }
        case 'roundWon':
        case 'errandWon':
        case 'mazeWon':
          if (e.type !== 'mazeWon') nextCue = 'roundWon';
          this.popups.push({ text: `+${e.points}`, x: LAYOUT.panel.x + 58, y: LAYOUT.panel.y + 22, born: this.time, color: C.LGREEN });
          break;
        case 'bought':
          this.announce(`${e.name} added to your basket. ${e.count} in the basket.`);
          if (this.duel) this.boughtPending = true;
          else this.noteBought();
          break;
        case 'petHate':
          if (e.strike === 1) nextCue = 'alert';
          else this.fatalHate = e.id;
          break;
        case 'gameOver':
          this.finalResult = e;
          break;
        case 'killScreen':
          killEvent = e;
          break;
        case 'prompt':
          prompt = e;
          break;
        default:
          break;
      }
    }
    if (prompt) this.promptKind = prompt.kind;
    if (killEvent) return this.enterKillScreen(killEvent);
    if (trip) {
      this.pendingTrip = { ...trip, beats: beats.splice(splitAt), prompt };
      if (trip.kind === 'return') {
        // the way back has no door scene: straight to the loading screen, then the shop
        this.startWalk();
        return undefined;
      }
      this.promptKind = 'walk';
      this.dialogue.show(beats, '');
      this.beatStarted();
      return undefined;
    }
    let promptText = '';
    if (prompt && ['ask', 'bluff', 'riddle'].includes(prompt.kind)) promptText = prompt.text;
    if (!beats.length && prompt?.text) {
      beats.push({ title: this.mongerTitle, tone: 'monger', text: prompt.text, cue: null });
      promptText = '';
    }
    this.dialogue.show(beats, promptText);
    this.beatStarted();
    this.refocusEntry();
    return undefined;
  }

  /** Puts the cursor back in the hidden text input, except where it is not wanted (riddles, the walk). */
  refocusEntry() {
    if (this.mode !== 'play' || this.entry.disabled) return;
    if (['riddle', 'walk'].includes(this.promptKind)) this.entry.blur();
    else if (['ask', 'bluff', 'confirm'].includes(this.promptKind)) this.entry.focus({ preventScroll: true });
  }

  /** The player has been sent through the door: the walk starts, and the duel or errand shop appears when it ends. */
  startWalk() {
    const { kind, id, theme } = this.pendingTrip;
    const reduced = prefersReducedMotion();
    const returning = kind === 'return';
    const start = reduced || returning ? WALK_T.load : 0;
    const tip = this.tips.maybe(id);
    this.walk = { t0: this.time - start, last: start - 1, theme, scene: createWalk(theme), reduced, tip, end: walkEnd(tip) };
    this.mode = 'walk';
    this.overlay = null;
    this.entry.value = '';
    this.entry.blur();
    this.entry.disabled = true;
    const trip = returning ? 'You head back to the shop.' : `You walk through the door marked ${theme.door} and arrive at ${theme.name}.`;
    this.announce(tip ? `${trip} Tip: ${tip}` : trip);
  }

  /** The title screen cycles tagline, then a tip from any group (it is the one place that can teach every pet hate), then the tagline again. */
  advanceTitleTip() {
    const tip = this.titleTip;
    if (tip && titleBanner(this.time - tip.t0, tip.text, { reduced: prefersReducedMotion() }).kind !== 'done') return;
    const text = this.tips.next(...this.tips.topics());
    this.titleTip = text ? { text, t0: this.time } : null;
  }

  skipWalk() {
    const step = skipTarget(this.time - this.walk.t0);
    if (step.action === 'jump') {
      this.walk.t0 = this.time - step.to;
      this.walk.last = step.to - 1;
    } else {
      this.finishWalk();
    }
  }

  finishWalk() {
    const { kind, theme, beats, prompt } = this.pendingTrip;
    this.pendingTrip = null;
    this.walk = null;
    this.mode = 'play';
    this.entry.disabled = false;
    if (kind === 'duel') {
      this.errandView = null;
      this.duel = { theme, scene: createBonusScene(theme), fight: this.state.bonus };
      this.dialogue.rows = DUEL_LAYOUT.rows;
    } else {
      const scenes = { errand: createErrandScene, maze: createStockroomScene };
      this.errandView = scenes[kind] ? { theme, scene: scenes[kind](theme) } : null;
    }
    this.promptKind = prompt?.kind ?? (kind === 'duel' ? 'riddle' : 'ask');
    this.updateMood();
    this.dialogue.show(beats, prompt?.text ?? '');
    this.beatStarted();
    this.refocusEntry();
  }

  endDuel() {
    this.duel = null;
    this.hurt = null;
    this.dialogue.rows = 6;
    if (this.boughtPending) this.noteBought();
  }

  /** Flashes the BASKET row in the side panel and floats a +1 over it. */
  noteBought() {
    this.boughtPending = false;
    this.justBoughtUntil = this.time + 2500;
    const { x, y, h } = LAYOUT.panel;
    this.popups.push({ text: '+1', x: x + 82, y: y + h - 20, born: this.time, color: C.ORANGE });
  }

  updateMood() {
    const s = this.state;
    if (s.phase === Phase.GAME_OVER) this.mood = 'smug';
    else if (s.phase === Phase.ROUND_WON || s.phase === Phase.ERRAND_WON || s.phase === Phase.MAZE_WON) this.mood = 'defeated';
    else if (s.phase === Phase.BLUFF) this.mood = 'smug';
    else if (s.phase === Phase.BONUS) {
      const f = s.bonus ?? this.duel?.fight;
      const ratio = f ? f.foeHp / Math.max(1, f.foeMax) : 1;
      this.mood = ratio >= 1 ? 'smug' : ratio > 0.6 ? 'calm' : ratio > 0.3 ? 'flustered' : 'desperate';
    } else if (this.hateMood) this.mood = this.hateMood;
    else {
      const level = s.level ?? 1;
      this.mood = level >= 3 ? 'desperate' : level === 2 ? 'flustered' : 'calm';
    }
  }

  /** Plays the cue and screen-reader text for the beat that just appeared. */
  beatStarted() {
    const beat = this.dialogue.beat;
    if (!beat) return;
    if (beat.cue) this.sfx[beat.cue]?.();
    this.announce(beat.sr ?? [beat.title, beat.header, beat.text].filter(Boolean).join(': '));
  }

  announce(line) {
    const p = document.createElement('p');
    p.textContent = line;
    this.srLog.append(p);
    while (this.srLog.childElementCount > 8) this.srLog.firstElementChild.remove();
  }

  submitText(text) {
    if (!this.game) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    this.sfx.submit();
    this.entry.value = '';
    this.apply(this.game.submit(trimmed));
  }

  advanceDialogue() {
    const before = this.dialogue.beat;
    const outcome = this.dialogue.skip();
    if (outcome === 'advanced' && this.dialogue.beat !== before) this.beatStarted();
    return outcome;
  }

  handleEnter() {
    if (this.overlay) return this.closeOverlay();
    if (this.mode === 'killscreen') return this.advanceKillScreen();
    if (this.mode === 'walk') return this.skipWalk();
    if (this.nameEntry) return this.saveName();
    if (this.mode === 'title') return this.newGame();
    if (this.mode === 'gameover') return this.newGame();
    if (!this.dialogue.idle) return void this.advanceDialogue();
    switch (this.promptKind) {
      case 'continue':
        this.endDuel();
        return this.apply(this.game.advance());
      case 'return':
        return this.apply(this.state.phase === Phase.MAZE_WON ? this.game.returnFromMaze() : this.game.returnFromErrand());
      case 'gameOver':
        return this.showGameOver();
      case 'walk':
        return this.startWalk();
      case 'maze':
        return this.enterMaze();
      case 'riddle':
        return undefined;
      default:
        return this.submitText(this.entry.value);
    }
  }

  /** Through the stockroom door and into the maze. Nothing moves until the first direction is held. */
  enterMaze() {
    this.mazeView = new MazeView(this.game.mazeRun.maze);
    this.mazeCaption = null;
    this.letGoOfMaze();
    this.mode = 'maze';
    this.overlay = null;
    this.entry.value = '';
    this.entry.blur();
    this.entry.disabled = true;
    this.announce('You are in the stockroom maze. Hold the arrow keys or W A S D to walk, or touch and hold where you want to go. Release to stop. Eat the crumbs, dodge the mice, use the glowing doors to jump across the maze and reach the cheese in the middle. P pauses.');
  }

  /** The maze is over (won, lost or abandoned): back to the dialogue box. */
  leaveMaze() {
    this.mazeView = null;
    this.mazeCaption = null;
    this.letGoOfMaze();
    this.mode = 'play';
    this.entry.disabled = false;
  }

  /** Lets go of every key and finger, so the customer stands still. */
  letGoOfMaze() {
    this.touch = null;
    this.touchHeld = [];
    this.game?.releaseMazeAll();
  }

  toggleMazePause() {
    const run = this.game?.mazeRun;
    if (!run || this.mode !== 'maze') return;
    run.paused = !run.paused;
    if (run.paused) this.letGoOfMaze();
    this.announce(run.paused ? 'Paused.' : 'Running.');
  }

  /** While a finger or the mouse button is down, the customer walks towards it. */
  steerTouch() {
    const run = this.game.mazeRun;
    let want = [];
    if (this.touch && !run.paused && !this.overlay) {
      const p = this.mazeView.centre(run.player.x, run.player.y);
      want = touchDirections(this.touch.x - p.x, this.touch.y - p.y);
    }
    if (want.join() === this.touchHeld.join()) return;
    this.touchHeld.forEach((dir) => this.game.releaseMaze(dir));
    want.forEach((dir) => this.game.holdMaze(dir));
    this.touchHeld = want;
  }

  /** Runs the maze for one frame and reacts to what happened in it. */
  updateMaze(dt) {
    this.steerTouch();
    if (this.overlay) return;
    const graceMs = this.game.mazeRun?.graceMs ?? 0;
    const result = this.game.tickMaze(dt);
    if (!result.events.length) return;
    for (const e of result.events) {
      if (e.type === 'mazeCrumb') this.sfx.crumb();
      if (e.type === 'mazeWarp') {
        this.sfx.warp();
        this.mazeView.warped(this.time, e.to, e.id);
      }
      if (e.type === 'mazeCaught') {
        this.sfx.caught();
        this.mazeView.hit(this.time);
        this.mazeCaption = { text: e.text, until: this.time + graceMs };
        this.announce(e.text);
      }
    }
    if (result.events.some((e) => e.type === 'mazeEnd')) {
      this.leaveMaze();
      this.apply(result);
    } else {
      this.state = result.state;
    }
  }

  /** Holding a direction key walks (and resumes a paused game); letting go stops. P, Space, Enter or Escape pause; Q gives up while paused. */
  onMazeKey(e) {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const run = this.game.mazeRun;
    if (key in MAZE_KEYS) {
      e.preventDefault();
      const dir = MAZE_KEYS[key];
      if (e.repeat) {
        // auto-repeat only tops up a key that was let go of by a pause; it never resumes a paused game
        if (!run.paused && !run.held.includes(dir)) this.game.holdMaze(dir);
        return;
      }
      if (run.paused) this.toggleMazePause();
      this.game.holdMaze(dir);
    } else if (['p', ' ', 'Enter', 'Escape'].includes(key)) {
      e.preventDefault();
      if (!e.repeat) this.toggleMazePause();
    } else if (key === 'q' && run.paused) {
      e.preventDefault();
      this.leaveMaze();
      this.apply(this.game.quit());
    }
  }

  /** A direction key is let go. */
  onKeyUp(e) {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (this.mode === 'maze' && key in MAZE_KEYS) this.game.releaseMaze(MAZE_KEYS[key]);
  }

  /** A click only matters for the status row or a paused game, which toggle pause; walking is done by holding. */
  onMazeTap(x, y) {
    if (this.game.mazeRun.paused || y < 16) this.toggleMazePause();
  }

  /** The canvas pixel under a pointer event. */
  canvasPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * SCREEN_W, y: ((e.clientY - rect.top) / rect.height) * SCREEN_H };
  }

  /** Putting a finger (or the mouse button) down in the maze starts walking towards it. */
  onPointerDown(e) {
    if (this.mode !== 'maze' || this.overlay || this.game.mazeRun.paused) return;
    const p = this.canvasPoint(e);
    if (p.y < 16) return;
    this.touch = { id: e.pointerId, ...p };
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // a pointer that has already gone away cannot be captured; the touch just ends with its pointerup
    }
  }

  onPointerMove(e) {
    if (this.touch?.id === e.pointerId) Object.assign(this.touch, this.canvasPoint(e));
  }

  /** Lifting the finger stops the customer, and the click that follows the lift is ignored. */
  onPointerEnd(e) {
    if (this.touch?.id !== e.pointerId) return;
    this.suppressClickUntil = performance.now() + 400;
    this.touch = null;
    if (this.mode === 'maze') this.steerTouch();
  }

  /** Clearing the final round: the picture falls apart, then a fake BASIC prompt reports the crash. */
  enterKillScreen(event) {
    const { config } = this.bundle;
    const script = buildScript(config.killScreen, { title: config.title, product: config.product.singular, total: event.total });
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const start = reduced ? KILL_T.basic : 0;
    this.kill = { t0: this.time - start, last: start, script };
    this.mode = 'killscreen';
    this.overlay = null;
    this.mood = 'defeated';
    this.entry.value = '';
    this.entry.blur();
    this.entry.disabled = true;
    this.announce(`The game crashes. ${errorText(config.killScreen, { product: config.product.singular, total: event.total })} READY.`);
  }

  /** Enter / tap during the kill screen: skip ahead a stage, and from the final stage go on to game over. */
  advanceKillScreen() {
    const step = skipAction(this.time - this.kill.t0);
    if (step.action === 'jump') {
      this.kill.t0 = this.time - step.to;
      this.kill.last = step.to;
    } else if (step.action === 'finish') {
      this.kill = null;
      this.showGameOver();
    }
  }

  showGameOver() {
    const r = this.finalResult ?? { reason: 'walkout', score: this.state.score, roundsCleared: this.state.roundsCleared, named: this.state.requested.length, bought: this.state.basket.length };
    const entry = { score: r.score, rounds: r.roundsCleared, named: r.named };
    this.rank = this.startAt ? null : this.scores.rankFor(entry);
    this.mode = 'gameover';
    if (this.rank === null) {
      this.entry.blur();
      this.entry.disabled = true;
      return;
    }
    this.nameEntry = entry;
    this.entry.maxLength = MAX_NAME;
    this.entry.disabled = false;
    this.entry.value = this.scores.lastName();
    this.entry.focus({ preventScroll: true });
    this.entry.select();
    this.sfx.roundWon();
    this.announce(`New high score, rank ${this.rank}. Type your name and press Enter to save, or Escape to skip.`);
  }

  saveName() {
    if (!this.nameEntry) return;
    this.rank = this.scores.add({ ...this.nameEntry, name: this.entry.value });
    this.finishNameEntry();
    this.sfx.submit();
    if (this.rank !== null) {
      this.announce(`Saved at rank ${this.rank} on the high score table.`);
      this.overlay = 'scores';
      this.scoreHighlight = this.rank - 1;
    }
  }

  skipName() {
    if (!this.nameEntry) return;
    this.rank = null;
    this.finishNameEntry();
  }

  finishNameEntry() {
    this.nameEntry = null;
    this.entry.maxLength = this.entryMaxLength;
    this.entry.value = '';
    this.entry.blur();
    this.entry.disabled = true;
  }

  /** What the TAB list shows: the current errand's products while in the other shops, otherwise the cheeses named. */
  get listed() {
    return this.state?.errand?.requested ?? this.state?.requested ?? [];
  }

  /** Pages in the TAB overlay's current view: the cheeses asked for, or the basket. */
  get listPages() {
    return this.listView === 'basket' ? listPageCount(this.state?.basket?.length ?? 0, 'basket') : listPageCount(this.listed.length);
  }

  /** Switches the TAB overlay between its two views; the basket opens on its newest page. */
  setListView(view) {
    this.listView = view;
    this.listPage = view === 'basket' ? this.listPages - 1 : 0;
  }

  /** Moves the TAB overlay's page by `step`, clamped to the pages that exist. */
  turnListPage(step) {
    this.listPage = Math.max(0, Math.min(this.listPages - 1, this.listPage + step));
  }

  /** True while keystrokes should reach the hidden text input (playing, or typing a high-score name). */
  get typing() {
    return this.mode === 'play' || this.nameEntry !== null;
  }

  /** Whether the whole name in the input is selected, so the next key replaces it. */
  get nameSelected() {
    const e = this.entry;
    return e.value.length > 0 && e.selectionStart === 0 && e.selectionEnd === e.value.length;
  }

  quit() {
    if (this.mode !== 'play' || this.state.phase === Phase.GAME_OVER) return;
    this.overlay = null;
    this.pendingTrip = null;
    this.apply(this.game.quit());
  }

  closeOverlay() {
    this.overlay = null;
    if (this.nameEntry) this.entry.focus({ preventScroll: true });
    else this.refocusEntry();
  }

  toggleOverlay(kind) {
    if (this.mode === 'killscreen') return;
    if (this.overlay === kind) return this.closeOverlay();
    if (kind === 'list' && this.mode !== 'play') return;
    this.overlay = kind;
    this.listPage = 0;
    this.listView = 'asked';
    this.scoreHighlight = null;
  }

  perform(action) {
    this.sfx.unlock();
    switch (action.type) {
      case 'help':
        return this.toggleOverlay('help');
      case 'list':
        return this.toggleOverlay('list');
      case 'scores':
        return this.toggleOverlay('scores');
      case 'saveName':
        return this.saveName();
      case 'skipName':
        return this.skipName();
      case 'mute':
        return void this.sfx.toggleMute();
      case 'quit':
        if (this.mode !== 'play') return undefined;
        if (this.time < this.quitArmedUntil) {
          this.quitArmedUntil = 0;
          return this.quit();
        }
        this.quitArmedUntil = this.time + QUIT_ARM_MS;
        return undefined;
      case 'skip':
        return void this.advanceDialogue();
      case 'enter':
        return this.handleEnter();
      case 'focus':
        return this.refocusEntry();
      case 'riddle':
        if (this.promptKind !== 'riddle' || !this.dialogue.idle) return undefined;
        this.sfx.submit();
        return this.apply(this.game.answerRiddle(action.index));
      case 'confirm':
        return this.apply(this.game.answerConfirm(action.yes));
      case 'bluff':
        this.entry.value = '';
        return this.apply(this.game.answerBluff(action.choice));
      default:
        return undefined;
    }
  }

  // ------------------------------------------------------------------- input

  bind() {
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
    window.addEventListener('resize', () => this.fit());
    window.visualViewport?.addEventListener('resize', () => this.fit());
    this.canvas.addEventListener('click', (e) => this.onClick(e));
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.canvas.addEventListener('pointerup', (e) => this.onPointerEnd(e));
    this.canvas.addEventListener('pointercancel', (e) => this.onPointerEnd(e));
    // switching tabs or apps must not leave the mice running, or a key stuck down
    const autoPause = () => {
      if (this.mode !== 'maze') return;
      if (this.game.mazeRun.paused) this.letGoOfMaze();
      else this.toggleMazePause();
    };
    window.addEventListener('blur', autoPause);
    document.addEventListener('visibilitychange', () => document.hidden && autoPause());
    this.entry.addEventListener('input', () => this.sfx.key());
    // Clicking outside the canvas (the border) should still let you type.
    document.body.addEventListener('click', (e) => {
      if (e.target !== this.canvas && this.mode === 'play' && !this.overlay) this.refocusEntry();
    });
  }

  onKey(e) {
    this.sfx.unlock();
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'F1') {
      e.preventDefault();
      return this.toggleOverlay('help');
    }
    if (e.key === 'F2') {
      e.preventDefault();
      return void this.sfx.toggleMute();
    }
    if (e.key === 'F3') {
      e.preventDefault();
      return this.toggleOverlay('scores');
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      return this.toggleOverlay('list');
    }
    if (this.overlay === 'list') {
      if (e.key.toLowerCase() === 'b') this.setListView(this.listView === 'basket' ? 'asked' : 'basket');
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') this.turnListPage(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') this.turnListPage(-1);
      else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.closeOverlay();
      e.preventDefault();
      return undefined;
    }
    if (this.overlay === 'help' || this.overlay === 'scores') {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.closeOverlay();
      e.preventDefault();
      return undefined;
    }
    if (this.mode === 'maze') return this.onMazeKey(e);
    if (e.key === 'Escape') {
      e.preventDefault();
      this.quitArmedUntil = 0;
      return this.skipName();
    }
    if (e.key === 'Enter' || (e.key === ' ' && this.mode !== 'play' && !this.nameEntry)) {
      e.preventDefault();
      return this.handleEnter();
    }
    if (!this.typing) return undefined;

    if (this.mode === 'play' && this.promptKind === 'riddle') {
      if (e.key.length === 1) {
        e.preventDefault();
        const index = 'abcd'.indexOf(e.key.toLowerCase());
        const number = '1234'.indexOf(e.key);
        const pick = index >= 0 ? index : number;
        if (pick >= 0) return this.perform({ type: 'riddle', index: pick });
      }
      return undefined;
    }

    if (document.activeElement !== this.entry && !this.entry.disabled) this.entry.focus({ preventScroll: true });

    // One-key answers while the entry line is empty.
    if (this.mode === 'play' && this.dialogue.idle && this.entry.value === '' && e.key.length === 1) {
      const k = e.key.toLowerCase();
      if (this.promptKind === 'confirm' && (k === 'y' || k === 'n')) {
        e.preventDefault();
        return this.perform({ type: 'confirm', yes: k === 'y' });
      }
      if (this.promptKind === 'bluff' && (k === 'y' || k === 'n')) {
        e.preventDefault();
        return this.perform({ type: 'bluff', choice: k === 'y' ? 'real' : 'invented' });
      }
    }
    return undefined;
  }

  onClick(e) {
    this.sfx.unlock();
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * SCREEN_W;
    const y = ((e.clientY - rect.top) / rect.height) * SCREEN_H;
    if (this.mode === 'killscreen') return this.advanceKillScreen();
    if (this.overlay) {
      if (this.overlay === 'list') {
        const t = LIST_TOGGLE_HIT;
        if (x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) {
          this.setListView(this.listView === 'basket' ? 'asked' : 'basket');
          return;
        }
        const [top, bottom] = this.listView === 'basket' ? [138, 152] : [150, 168];
        if (this.listPages > 1 && y > top && y < bottom) {
          this.turnListPage(x > 160 ? 1 : -1);
          return;
        }
      }
      this.closeOverlay();
      return;
    }
    if (this.mode === 'maze') {
      if (performance.now() < this.suppressClickUntil) return;
      return this.onMazeTap(x, y);
    }
    const hit = this.hits.find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h);
    if (hit) {
      this.perform(hit.action);
      return;
    }
    if (this.mode === 'walk') return void this.skipWalk();
    if (this.mode === 'title' || this.mode === 'gameover') {
      if (this.nameEntry) this.entry.focus({ preventScroll: true });
      else this.newGame();
      return;
    }
    if (!this.dialogue.idle) return void this.advanceDialogue();
    if (['continue', 'gameOver', 'walk', 'return', 'maze'].includes(this.promptKind)) return void this.handleEnter();
    this.refocusEntry();
  }

  fit() {
    const vv = window.visualViewport;
    const w = vv ? vv.width : window.innerWidth;
    const h = vv ? vv.height : window.innerHeight;
    let scale = Math.min(w / SCREEN_W, h / SCREEN_H);
    if (scale >= 2) scale = Math.floor(scale);
    document.documentElement.style.setProperty('--scale', String(Math.max(0.5, scale)));
  }

  // ---------------------------------------------------------------- drawing

  frame(ts) {
    const dt = Math.min(100, ts - (this.lastTs || ts));
    this.lastTs = ts;
    this.time = ts;
    this.update(dt);
    this.draw();
    requestAnimationFrame((t) => this.frame(t));
  }

  update(dt) {
    if (this.mode === 'play' && !this.overlay) {
      const ch = this.dialogue.update(dt);
      if (ch && ch !== ' ') this.sfx.blip(ch);
    }
    if (this.mode === 'maze') this.updateMaze(dt);
    if (this.mode === 'killscreen') {
      const elapsed = this.time - this.kill.t0;
      for (const cue of cuesCrossed(this.kill.last, elapsed)) this.sfx[cue]?.();
      this.kill.last = elapsed;
    }
    if (this.mode === 'walk') {
      const elapsed = this.time - this.walk.t0;
      for (const cue of walkCues(this.walk.last, elapsed)) this.sfx[cue]?.();
      this.walk.last = elapsed;
      if (elapsed >= this.walk.end) this.finishWalk();
    }
    if (this.mode === 'title') this.advanceTitleTip();
    this.popups = this.popups.filter((p) => this.time - p.born < 1400);
  }

  draw() {
    const s = this.screen;
    this.hits = [];
    if (this.mode === 'title') {
      const { title, tagline } = this.bundle.config;
      const top = this.scores.entries()[0] ?? null;
      const banner = this.titleTip ? titleBanner(this.time - this.titleTip.t0, this.titleTip.text, { reduced: prefersReducedMotion() }) : null;
      this.hits = drawTitle(s, this.scene, { time: this.time, top, muted: this.sfx.muted, title, tagline, banner });
    } else if (this.mode === 'killscreen') {
      drawKillScreen(s, this.time - this.kill.t0, { drawBase: () => this.drawPlay(), script: this.kill.script });
      this.hits = [];
    } else if (this.mode === 'walk') {
      this.drawWalk();
    } else if (this.mode === 'maze') {
      this.drawMaze();
    } else if (this.mode === 'gameover') {
      this.hits = drawGameOver(s, this.scene, {
        time: this.time,
        result: this.finalResult ?? { reason: 'walkout', score: 0, roundsCleared: 0, named: 0 },
        subtitle: this.gameOverSubtitle(),
        best: this.scores.best(),
        rank: this.rank,
        nameEntry: this.nameEntry ? { text: this.entry.value, selected: this.nameSelected } : null,
        muted: this.sfx.muted,
      });
    } else {
      this.drawPlay();
    }
    if (this.overlay === 'help') drawHelp(s, this.bundle.lines.help, helpExtras(this.bundle));
    if (this.overlay === 'list') {
      const errand = this.state?.errand;
      drawList(s, this.listed, this.listPage, {
        view: this.listView,
        basket: this.state?.basket ?? [],
        noun: errand ? errand.noun.plural.toUpperCase() : undefined,
      });
    }
    if (this.overlay === 'scores') drawScores(s, this.scores.entries(), { highlight: this.scoreHighlight, time: this.time });
  }

  gameOverSubtitle() {
    const reason = this.finalResult?.reason;
    if (reason === 'killscreen') return this.bundle.config.killScreen?.subtitle ?? null;
    if (reason === 'ejected' || reason === 'caged') {
      const hates = [this.bundle.config, ...(this.bundle.errands ?? [])].flatMap((source) => source.petHates ?? []);
      return hates.find((h) => h.id === this.fatalHate)?.subtitle ?? null;
    }
    return null;
  }

  drawWalk() {
    const s = this.screen;
    const elapsed = this.time - this.walk.t0;
    if (elapsed >= WALK_T.load) {
      drawLoading(s, elapsed - WALK_T.load, this.walk.theme.place, { reduced: this.walk.reduced, tip: this.walk.tip });
      return;
    }
    const { scene, dialogue } = LAYOUT;
    s.clear(C.BLUE);
    s.frame(scene.x - 1, scene.y - 1, scene.w + 2, scene.h + 2, C.LBLUE);
    this.walk.scene.draw(s, scene.x, scene.y, elapsed);
    drawPanel(s, this.state, this.scores.best(), this.time);
    if (!this.walk.caption) {
      this.walk.caption = new Dialogue();
      this.walk.caption.show([{ title: null, tone: 'narrator', text: `HEADING FOR ${this.walk.theme.place}...` }]);
      this.walk.caption.skip();
    }
    this.walk.caption.draw(s, dialogue.x, dialogue.y, dialogue.w, dialogue.h, { time: this.time });
    this.hits.push(...drawEntry(s, { mode: 'walking', text: '', time: this.time, enabled: false }));
    this.hits.push(...drawHints(s, { muted: this.sfx.muted, quitArmed: false }));
  }

  drawMaze() {
    const run = this.game.mazeRun;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const recovering = this.mazeCaption && this.time < this.mazeCaption.until;
    const caption = recovering ? this.mazeCaption.text : run.started ? MAZE_HINT : MAZE_HINT_START;
    this.mazeView.draw(this.screen, { time: this.time, run, score: this.state.score, caption, paused: run.paused, reduced });
  }

  drawPlay() {
    const s = this.screen;
    const { scene, dialogue } = LAYOUT;
    const duel = this.duel;
    const age = (who) => (this.hurt?.who === who ? this.time - this.hurt.at : Infinity);
    const playerHurt = age('player') < 420;
    const foeAge = age('foe');
    s.clear(C.BLUE);
    const flash = playerHurt && Math.floor(age('player') / 70) % 2 === 0;
    s.frame(scene.x - 1, scene.y - 1, scene.w + 2, scene.h + 2, flash ? C.PINK : duel ? C.PURPLE : C.LBLUE);
    const speaking = this.dialogue.typing && ['monger', 'offer', 'foe'].includes(this.dialogue.beat?.tone);
    const view = { t: this.time, talking: speaking, mood: this.mood, foeHitAge: foeAge };
    const beat = this.dialogue.beat;
    const vignetteId = duel ? null : beat?.view ?? null;
    if (vignetteId !== this.viewId) {
      this.viewId = vignetteId;
      this.viewStart = this.time;
    }
    const vignette = this.vignette(vignetteId);
    if (vignette) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      s.frame(scene.x - 1, scene.y - 1, vignette.width + 2, vignette.height + 2, C.LBLUE);
      vignette.draw(s, scene.x, scene.y, {
        t: this.time,
        age: reduced ? Infinity : this.time - this.viewStart,
        talking: this.dialogue.typing && beat.tone === 'foe',
        board: beat.board ?? null,
      });
    } else if (duel) {
      const shake = playerHurt ? (Math.floor(age('player') / 45) % 2 ? 2 : -2) : 0;
      s.clipped(scene.x, scene.y, scene.w, scene.h, () => duel.scene.draw(s, scene.x + shake, scene.y, view));
      drawDuelPanel(s, this.state, duel.fight, duel.theme, this.scores.best(), this.time, { hurtAge: age('player') === Infinity ? null : age('player') });
    } else {
      (this.errandView?.scene ?? this.scene).draw(s, scene.x, scene.y, view);
      drawPanel(s, { ...this.state, justAdded: this.time < this.justAddedUntil, justBought: this.time < this.justBoughtUntil }, this.scores.best(), this.time);
    }
    if (!vignette) drawPopups(s, this.popups, this.time);
    const box = duel ? DUEL_LAYOUT.dialogue : dialogue;
    this.dialogue.draw(s, box.x, box.y, box.w, box.h, { time: this.time });

    const askingRiddle = duel && this.promptKind === 'riddle';
    if (askingRiddle && this.dialogue.idle && this.state.bonus) {
      this.hits.push(...drawRiddleChoices(s, this.state.bonus.choices));
    } else {
      const entryMode = this.dialogue.idle ? this.promptKind : 'busy';
      this.hits.push(...drawEntry(s, { mode: entryMode, text: this.entry.value, time: this.time, enabled: !this.entry.disabled }));
    }
    this.hits.push(...drawHints(s, { muted: this.sfx.muted, quitArmed: this.time < this.quitArmedUntil }));
  }
}

function showFatal(canvas, error) {
  console.error(error);
  const box = document.getElementById('fatal');
  const onFile = location.protocol === 'file:';
  box.innerHTML = '';
  const title = document.createElement('strong');
  title.textContent = 'Cheese Shop 64 could not start.';
  const detail = document.createElement('p');
  detail.textContent = onFile
    ? 'This page was opened straight from disk, and browsers block loading the game data that way. Serve the folder instead: run "npm start" and open http://localhost:8080.'
    : `Something went wrong while loading the game data: ${error?.message ?? error}`;
  box.append(title, detail);
  box.hidden = false;
  const screen = new Screen(canvas);
  screen.clear(C.BLUE);
  screen.textCentered('COULD NOT LOAD', 160, 90, C.WHITE);
}

async function main() {
  const canvas = document.getElementById('screen');
  const entry = document.getElementById('entry');
  const srLog = document.getElementById('sr-log');
  try {
    const params = new URLSearchParams(location.search);
    const seedParam = params.get('seed');
    const seed = seedParam !== null && seedParam !== '' ? Number(seedParam) : null;
    const readJson = browserReader();
    const index = await loadShopIndex(readJson);
    const shopId = params.get('shop') || index.default;
    const bundle = await loadShop(shopId, readJson);
    const app = new App({ canvas, entry, srLog, bundle, seed: Number.isFinite(seed) ? seed : null, startAt: params.get('start') || null });
    window.__cheeseShop64 = app; // handy for debugging and browser tests
    app.start();
  } catch (error) {
    showFatal(canvas, error);
  }
}

main();

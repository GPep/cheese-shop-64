// Browser entry point: loads a shop's data, runs the Game core and renders it as a 320x200 retro screen.
import { Game, Phase } from './core/game.js';
import { levelForProgress } from './core/excuses.js';
import { mulberry32, defaultRng } from './core/rng.js';
import { browserReader, loadShop, loadShopIndex } from './data/loader.js';
import { Screen } from './render/screen.js';
import { C, SCREEN_W, SCREEN_H } from './render/palette.js';
import { createScene } from './scenes/index.js';
import { Sfx } from './audio/sfx.js';
import { Dialogue } from './ui/dialogue.js';
import { LAYOUT } from './ui/layout.js';
import { drawPanel, drawPopups, drawEntry, drawHints, drawHelp, drawList, drawScores, listPageCount } from './ui/hud.js';
import { drawTitle, drawGameOver } from './ui/screens.js';
import { buildScript, drawKillScreen, cuesCrossed, skipAction, errorText, T as KILL_T } from './ui/killscreen.js';
import { HighScoreStore, MAX_NAME } from './core/highscores.js';

const SCORES_KEY = 'cheeseShop64.scores';
const QUIT_ARM_MS = 3000;

const HELP_EXTRAS = [
  'Yellow = popular. TAB = your list.',
  'F2 = sound. F3 = high scores.',
  'Tap the bottom row to type.',
];

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

class App {
  constructor({ canvas, entry, srLog, bundle, seed }) {
    this.canvas = canvas;
    this.entry = entry;
    this.srLog = srLog;
    this.bundle = bundle;
    this.seed = seed;
    this.screen = new Screen(canvas);
    this.scene = createScene(bundle.config.scene);
    this.sfx = new Sfx();
    this.dialogue = new Dialogue({ cols: 37, rows: 6 });
    this.mongerTitle = bundle.config.monger.name.toUpperCase();
    this.scores = new HighScoreStore(safeStorage(), { key: `${SCORES_KEY}.${bundle.config.id}` });
    this.entryMaxLength = entry.maxLength;

    this.mode = 'title'; // title | play | killscreen | gameover
    this.overlay = null; // null | help | list | scores
    this.listPage = 0;
    this.scoreHighlight = null;
    this.game = null;
    this.state = null;
    this.promptKind = 'ask';
    this.finalResult = null;
    this.kill = null; // { t0, last, script } while the kill screen plays
    this.rank = null; // table position earned by the game that just ended
    this.nameEntry = null; // { score, rounds, named } while the player types their name
    this.popups = [];
    this.hits = [];
    this.time = 0;
    this.lastTs = 0;
    this.quitArmedUntil = 0;
    this.justAddedUntil = 0;
    this.mood = 'calm';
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
    this.kill = null;
    this.rank = null;
    this.nameEntry = null;
    this.entry.maxLength = this.entryMaxLength;
    this.entry.disabled = false;
    this.entry.value = '';
    this.entry.focus({ preventScroll: true });
    this.sfx.start();
    this.apply(this.game.start());
  }

  /** Turns a Game result into dialogue beats, sounds and HUD state. */
  apply(result) {
    const { events, state } = result;
    const previousCount = this.state?.requested.length ?? 0;
    this.state = state;
    if (state.requested.length > previousCount) this.justAddedUntil = this.time + 1200;
    this.updateMood();
    if (!events.length) return;

    const beats = [];
    let prompt = null;
    let nextCue = null;
    let killEvent = null;
    for (const e of events) {
      switch (e.type) {
        case 'say': {
          const beat = {
            title: e.who === 'monger' ? this.mongerTitle : null,
            tone: e.who === 'narrator' ? 'narrator' : 'monger',
            text: e.text,
            cue: nextCue,
          };
          nextCue = null;
          if (!beat.cue) beat.cue = { excuse: 'refuse', unknown: 'error', category: 'error', repeat: 'error', confirm: 'question', bluffIntro: 'alert' }[e.kind] ?? null;
          if (e.kind === 'gameOver') beat.cue = 'gameOver';
          beats.push(beat);
          break;
        }
        case 'offer':
          beats.push({ title: 'SPECIAL OFFER', tone: 'offer', text: e.text, cue: null });
          break;
        case 'reveal':
          beats.push({
            title: e.correct ? 'CORRECT!' : 'WRONG!',
            tone: e.correct ? 'good' : 'bad',
            header: `${e.name.toUpperCase()} IS ${e.real ? 'REAL' : 'INVENTED'}`,
            headerColor: C.WHITE,
            text: e.explanation.replace(/^(real|invented)!\s*/i, ''),
            cue: e.correct ? 'correct' : 'wrong',
          });
          break;
        case 'roundWon':
          nextCue = 'roundWon';
          this.popups.push({ text: `+${e.points}`, x: LAYOUT.panel.x + 58, y: LAYOUT.panel.y + 22, born: this.time, color: C.LGREEN });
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
    let promptText = '';
    if (prompt && (prompt.kind === 'ask' || prompt.kind === 'bluff')) promptText = prompt.text;
    if (!beats.length && prompt?.text) {
      beats.push({ title: this.mongerTitle, tone: 'monger', text: prompt.text, cue: null });
      promptText = '';
    }
    this.dialogue.show(beats, promptText);
    this.beatStarted();
  }

  updateMood() {
    const s = this.state;
    if (s.phase === Phase.GAME_OVER) this.mood = 'smug';
    else if (s.phase === Phase.ROUND_WON) this.mood = 'defeated';
    else if (s.phase === Phase.BLUFF) this.mood = 'smug';
    else {
      const level = levelForProgress(s.count, s.required, this.bundle.config.excuses?.levelThresholds);
      this.mood = level >= 3 ? 'desperate' : level === 2 ? 'flustered' : 'calm';
    }
  }

  /** Plays the cue and screen-reader text for the beat that just appeared. */
  beatStarted() {
    const beat = this.dialogue.beat;
    if (!beat) return;
    if (beat.cue) this.sfx[beat.cue]?.();
    this.announce([beat.title, beat.header, beat.text].filter(Boolean).join(': '));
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
    if (this.nameEntry) return this.saveName();
    if (this.mode === 'title') return this.newGame();
    if (this.mode === 'gameover') return this.newGame();
    if (!this.dialogue.idle) return void this.advanceDialogue();
    switch (this.promptKind) {
      case 'continue':
        return this.apply(this.game.advance());
      case 'gameOver':
        return this.showGameOver();
      default:
        return this.submitText(this.entry.value);
    }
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
    const r = this.finalResult ?? { reason: 'walkout', score: this.state.score, roundsCleared: this.state.roundsCleared, named: this.state.requested.length };
    const entry = { score: r.score, rounds: r.roundsCleared, named: r.named };
    this.rank = this.scores.rankFor(entry);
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
    this.apply(this.game.quit());
  }

  closeOverlay() {
    this.overlay = null;
    if (this.typing) this.entry.focus({ preventScroll: true });
  }

  toggleOverlay(kind) {
    if (this.mode === 'killscreen') return;
    if (this.overlay === kind) return this.closeOverlay();
    if (kind === 'list' && this.mode !== 'play') return;
    this.overlay = kind;
    this.listPage = 0;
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
        return void this.entry.focus({ preventScroll: true });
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
    window.addEventListener('resize', () => this.fit());
    window.visualViewport?.addEventListener('resize', () => this.fit());
    this.canvas.addEventListener('click', (e) => this.onClick(e));
    this.entry.addEventListener('input', () => this.sfx.key());
    // Clicking outside the canvas (the border) should still let you type.
    document.body.addEventListener('click', (e) => {
      if (e.target !== this.canvas && this.mode === 'play' && !this.overlay) this.entry.focus({ preventScroll: true });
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
      const pages = listPageCount(this.state?.requested.length ?? 0);
      if (e.key === 'ArrowRight' || e.key === 'PageDown') this.listPage = Math.min(pages - 1, this.listPage + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') this.listPage = Math.max(0, this.listPage - 1);
      else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.closeOverlay();
      e.preventDefault();
      return undefined;
    }
    if (this.overlay === 'help' || this.overlay === 'scores') {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.closeOverlay();
      e.preventDefault();
      return undefined;
    }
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

    if (document.activeElement !== this.entry && !this.entry.disabled) this.entry.focus({ preventScroll: true });

    // One-key answers while the entry line is empty.
    if (this.mode === 'play' && this.dialogue.idle && this.entry.value === '' && e.key.length === 1) {
      const k = e.key.toLowerCase();
      if (this.promptKind === 'confirm' && (k === 'y' || k === 'n')) {
        e.preventDefault();
        return this.perform({ type: 'confirm', yes: k === 'y' });
      }
      if (this.promptKind === 'bluff' && (k === 'r' || k === 'i')) {
        e.preventDefault();
        return this.perform({ type: 'bluff', choice: k === 'r' ? 'real' : 'invented' });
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
        const pages = listPageCount(this.state?.requested.length ?? 0);
        if (pages > 1 && y > 150 && y < 172) {
          this.listPage = x > 160 ? Math.min(pages - 1, this.listPage + 1) : Math.max(0, this.listPage - 1);
          return;
        }
      }
      this.closeOverlay();
      return;
    }
    const hit = this.hits.find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h);
    if (hit) {
      this.perform(hit.action);
      return;
    }
    if (this.mode === 'title' || this.mode === 'gameover') {
      if (this.nameEntry) this.entry.focus({ preventScroll: true });
      else this.newGame();
      return;
    }
    if (!this.dialogue.idle) return void this.advanceDialogue();
    if (this.promptKind === 'continue' || this.promptKind === 'gameOver') return void this.handleEnter();
    this.entry.focus({ preventScroll: true });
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
    if (this.mode === 'killscreen') {
      const elapsed = this.time - this.kill.t0;
      for (const cue of cuesCrossed(this.kill.last, elapsed)) this.sfx[cue]?.();
      this.kill.last = elapsed;
    }
    this.popups = this.popups.filter((p) => this.time - p.born < 1400);
  }

  draw() {
    const s = this.screen;
    this.hits = [];
    if (this.mode === 'title') {
      const { title, tagline } = this.bundle.config;
      const top = this.scores.entries()[0] ?? null;
      this.hits = drawTitle(s, this.scene, { time: this.time, top, muted: this.sfx.muted, title, tagline });
    } else if (this.mode === 'killscreen') {
      drawKillScreen(s, this.time - this.kill.t0, { drawBase: () => this.drawPlay(), script: this.kill.script });
      this.hits = [];
    } else if (this.mode === 'gameover') {
      this.hits = drawGameOver(s, this.scene, {
        time: this.time,
        result: this.finalResult ?? { reason: 'walkout', score: 0, roundsCleared: 0, named: 0 },
        subtitle: this.finalResult?.reason === 'killscreen' ? this.bundle.config.killScreen?.subtitle : null,
        best: this.scores.best(),
        rank: this.rank,
        nameEntry: this.nameEntry ? { text: this.entry.value, selected: this.nameSelected } : null,
        muted: this.sfx.muted,
      });
    } else {
      this.drawPlay();
    }
    if (this.overlay === 'help') drawHelp(s, this.bundle.lines.help, HELP_EXTRAS);
    if (this.overlay === 'list') drawList(s, this.state?.requested ?? [], this.listPage);
    if (this.overlay === 'scores') drawScores(s, this.scores.entries(), { highlight: this.scoreHighlight, time: this.time });
  }

  drawPlay() {
    const s = this.screen;
    const { scene, dialogue } = LAYOUT;
    s.clear(C.BLUE);
    s.frame(scene.x - 1, scene.y - 1, scene.w + 2, scene.h + 2, C.LBLUE);
    const speaking = this.dialogue.typing && ['monger', 'offer'].includes(this.dialogue.beat?.tone);
    this.scene.draw(s, scene.x, scene.y, { t: this.time, talking: speaking, mood: this.mood });
    drawPanel(s, { ...this.state, justAdded: this.time < this.justAddedUntil }, this.scores.best(), this.time);
    drawPopups(s, this.popups, this.time);
    this.dialogue.draw(s, dialogue.x, dialogue.y, dialogue.w, dialogue.h, { time: this.time });

    const entryMode = this.dialogue.idle ? this.promptKind : 'busy';
    this.hits.push(...drawEntry(s, { mode: entryMode, text: this.entry.value, time: this.time, enabled: !this.entry.disabled }));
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
    const app = new App({ canvas, entry, srLog, bundle, seed: Number.isFinite(seed) ? seed : null });
    window.__cheeseShop64 = app; // handy for debugging and browser tests
    app.start();
  } catch (error) {
    showFatal(canvas, error);
  }
}

main();

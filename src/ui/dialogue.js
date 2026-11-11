// The dialogue box: queues "beats" (one speaker message each), types them out and paginates long text.
import { C } from '../render/palette.js';
import { wrapText } from '../render/screen.js';
import { toDrawable } from '../render/font.js';

const TONES = {
  monger: { border: C.LBLUE, text: C.WHITE, title: C.YELLOW },
  narrator: { border: C.CYAN, text: C.CYAN, title: C.WHITE },
  good: { border: C.LGREEN, text: C.LGREEN, title: C.WHITE },
  bad: { border: C.PINK, text: C.PINK, title: C.WHITE },
  offer: { border: C.YELLOW, text: C.WHITE, title: C.YELLOW },
  foe: { border: C.PURPLE, text: C.WHITE, title: C.PINK },
};

export class Dialogue {
  /**
   * @param {{cols?: number, rows?: number, charsPerSecond?: number}} options
   */
  constructor({ cols = 37, rows = 6, charsPerSecond = 55 } = {}) {
    this.cols = cols;
    this.rows = rows;
    this.charsPerSecond = charsPerSecond;
    this.clear();
  }

  clear() {
    this.queue = [];
    this.beat = null;
    this.pages = [];
    this.page = 0;
    this.typed = 0;
    this.carry = 0;
    this.promptText = '';
    this.promptLines = [];
  }

  /** Replaces whatever is showing with a new batch of beats. */
  show(beats, promptText = '') {
    this.clear();
    this.queue = beats.slice();
    this.setPrompt(promptText);
    this.#next();
  }

  setPrompt(text) {
    this.promptText = text || '';
    this.promptLines = this.promptText ? wrapText(this.promptText, this.cols) : [];
  }

  #next() {
    this.beat = this.queue.shift() ?? null;
    this.page = 0;
    this.typed = 0;
    this.carry = 0;
    if (!this.beat) {
      this.pages = [];
      return;
    }
    const lines = wrapText(this.beat.text, this.cols);
    const rows = Math.max(1, this.rows - (this.beat.header ? 1 : 0));
    this.pages = [];
    for (let i = 0; i < lines.length; i += rows) this.pages.push(lines.slice(i, i + rows));
    if (!this.pages.length) this.pages.push(['']);
  }

  get pageLines() {
    return this.pages[this.page] ?? [];
  }

  get pageChars() {
    return this.pageLines.reduce((n, l) => n + l.length, 0);
  }

  get typing() {
    return !!this.beat && this.typed < this.pageChars;
  }

  get hasMore() {
    return !!this.beat && (this.page < this.pages.length - 1 || this.queue.length > 0);
  }

  /** True when nothing is typing and nothing else is waiting: the player may now answer. */
  get idle() {
    return !this.typing && !this.hasMore;
  }

  /** Advance the typewriter. Returns the last character typed this tick, or '' if none. */
  update(dtMs) {
    if (!this.typing) return '';
    this.carry += (dtMs / 1000) * this.charsPerSecond;
    const step = Math.floor(this.carry);
    if (step <= 0) return '';
    this.carry -= step;
    const before = this.typed;
    this.typed = Math.min(this.pageChars, this.typed + step);
    const flat = this.pageLines.join('');
    return flat[this.typed - 1] ?? flat[before] ?? '';
  }

  /**
   * ENTER / tap: finish typing, else move to the next page or beat.
   * @returns {'finished'|'advanced'|'idle'}
   */
  skip() {
    if (this.typing) {
      this.typed = this.pageChars;
      return 'finished';
    }
    if (this.page < this.pages.length - 1) {
      this.page += 1;
      this.typed = 0;
      this.carry = 0;
      return 'advanced';
    }
    if (this.queue.length) {
      this.#next();
      return 'advanced';
    }
    return 'idle';
  }

  get speaker() {
    return this.beat ? this.beat.title ?? null : null;
  }

  get tone() {
    return TONES[this.beat?.tone] ?? TONES.monger;
  }

  /** Draws the box at (x, y) with outer size (w, h). */
  draw(screen, x, y, w, h, { time = 0 } = {}) {
    const tone = this.tone;
    screen.box(x, y, w, h, C.BLACK, tone.border);
    screen.frame(x + 1, y + 1, w - 2, h - 2, tone.border === C.LBLUE ? C.BLUE : C.BLACK);
    if (!this.beat) return;

    const title = this.beat.title ? toDrawable(this.beat.title) : null;
    if (title) {
      const tw = title.length * 8 + 8;
      screen.rect(x + 8, y - 4, tw, 9, C.BLACK);
      screen.text(title, x + 12, y - 3, tone.title);
    }

    let row = 0;
    const left = x + 6;
    const top = y + 8;
    if (this.beat.header) {
      screen.text(this.beat.header, left, top, this.beat.headerColor ?? C.YELLOW);
      row = 1;
    }
    let remaining = this.typed;
    for (const line of this.pageLines) {
      const shown = line.slice(0, Math.max(0, remaining));
      remaining -= line.length;
      if (shown) screen.text(shown, left, top + row * 9, tone.text);
      row += 1;
      if (remaining <= 0) break;
    }

    const showMore = !this.typing && this.hasMore;
    if (showMore && Math.floor(time / 350) % 2 === 0) {
      const ax = x + w - 14;
      const ay = y + h - 12;
      screen.rect(ax, ay, 7, 1, C.YELLOW);
      screen.rect(ax + 1, ay + 1, 5, 1, C.YELLOW);
      screen.rect(ax + 2, ay + 2, 3, 1, C.YELLOW);
      screen.rect(ax + 3, ay + 3, 1, 1, C.YELLOW);
    }

    const finishedLastPage = !this.typing && this.page === this.pages.length - 1 && this.queue.length === 0;
    if (finishedLastPage && this.promptLines.length) {
      const used = this.pageLines.length + (this.beat.header ? 1 : 0);
      if (used + this.promptLines.length <= this.rows) {
        this.promptLines.forEach((line, i) => screen.text(line, left, top + (used + i) * 9, C.LGREY));
      }
    }
  }
}

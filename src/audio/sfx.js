// Tiny Web Audio "sound chip": square/triangle blips and jingles. Silent until the first user gesture.
const STORE_KEY = 'cheeseShop64.muted';

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(STORE_KEY) === '1';
    } catch {
      /* storage may be unavailable */
    }
    this.lastBlip = 0;
    this.crumbHigh = false;
  }

  /** Must be called from a user gesture (key press / tap) before sound can play. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORE_KEY, this.muted ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  #tone(freq, start, dur, { type = 'square', vol = 0.05, slideTo = null } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.linearRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  #notes(list, opts = {}) {
    let at = 0;
    for (const [freq, dur] of list) {
      if (freq) this.#tone(freq, at, dur * 0.95, opts);
      at += dur;
    }
  }

  /** The shopkeeper's "voice": a short pitched blip per typed character. */
  blip(char = 'a') {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastBlip < 45) return;
    this.lastBlip = now;
    const code = char.charCodeAt(0) || 97;
    this.#tone(170 + (code % 7) * 24, 0, 0.04, { type: 'square', vol: 0.025 });
  }

  key() {
    this.#tone(900, 0, 0.02, { type: 'square', vol: 0.02 });
  }

  submit() {
    this.#notes([[520, 0.04], [780, 0.05]], { vol: 0.04 });
  }

  /** The excuse lands: a dismissive little "bwomp". */
  refuse() {
    this.#tone(190, 0, 0.16, { type: 'triangle', vol: 0.08, slideTo: 120 });
  }

  error() {
    this.#notes([[160, 0.07], [120, 0.1]], { type: 'square', vol: 0.05 });
  }

  question() {
    this.#notes([[440, 0.07], [660, 0.1]], { type: 'triangle', vol: 0.06 });
  }

  alert() {
    this.#notes([[880, 0.06], [660, 0.06], [880, 0.06], [660, 0.06]], { vol: 0.045 });
  }

  correct() {
    this.#notes([[523, 0.08], [659, 0.08], [784, 0.08], [1047, 0.22]], { vol: 0.06 });
  }

  roundWon() {
    this.#notes(
      [[523, 0.1], [523, 0.1], [523, 0.1], [659, 0.1], [784, 0.14], [0, 0.04], [659, 0.1], [784, 0.1], [1047, 0.32]],
      { vol: 0.06 },
    );
  }

  wrong() {
    this.#notes([[330, 0.14], [262, 0.14], [196, 0.14], [147, 0.4]], { type: 'square', vol: 0.06 });
  }

  gameOver() {
    this.#notes([[392, 0.18], [370, 0.18], [349, 0.18], [330, 0.18], [196, 0.5]], { type: 'triangle', vol: 0.09 });
  }

  start() {
    this.#notes([[262, 0.08], [330, 0.08], [392, 0.08], [523, 0.08], [392, 0.08], [523, 0.2]], { vol: 0.05 });
  }

  /** One-pixel-per-frame stick figure footstep. */
  step() {
    this.#tone(95 + Math.random() * 25, 0, 0.05, { type: 'triangle', vol: 0.07, slideTo: 60 });
  }

  /** A creaking door swinging open. */
  door() {
    this.#tone(210, 0, 0.5, { type: 'sawtooth', vol: 0.03, slideTo: 95 });
    this.#tone(160, 0.12, 0.4, { type: 'square', vol: 0.02, slideTo: 80 });
  }

  /** The tape loader: a stream of alternating shrill pulses. */
  loading() {
    for (let i = 0; i < 26; i++) {
      this.#tone(i % 2 ? 1400 : 700 + (i % 5) * 90, i * 0.025, 0.022, { type: 'square', vol: 0.03 });
    }
  }

  /** One burst of the kill screen's falling-apart noise: a few random-pitched squares and saws. */
  glitch() {
    for (let i = 0; i < 3; i++) {
      const type = Math.random() < 0.5 ? 'square' : 'sawtooth';
      this.#tone(60 + Math.random() * 1800, i * 0.03, 0.035, { type, vol: 0.035 });
    }
  }

  /** A cage door slamming: a high ring over a low thud. */
  clang() {
    this.#tone(1180, 0, 0.35, { type: 'square', vol: 0.04, slideTo: 940 });
    this.#tone(1560, 0.01, 0.25, { type: 'square', vol: 0.025, slideTo: 1240 });
    this.#tone(110, 0, 0.22, { type: 'triangle', vol: 0.09, slideTo: 55 });
  }

  /** The machine gives up: a long falling sweep with a rumble underneath. */
  crash() {
    this.#tone(1400, 0, 0.7, { type: 'sawtooth', vol: 0.08, slideTo: 40 });
    this.#tone(120, 0, 0.7, { type: 'square', vol: 0.06, slideTo: 30 });
  }

  /** A crumb eaten in the stockroom maze: the smallest chirp, alternating pitch so a trail sounds like a waka-waka. */
  crumb() {
    this.#tone(this.crumbHigh ? 640 : 480, 0, 0.035, { type: 'square', vol: 0.025 });
    this.crumbHigh = !this.crumbHigh;
  }

  /** A mouse gets the customer: a squeak that falls over. */
  caught() {
    this.#tone(1500, 0, 0.12, { type: 'square', vol: 0.05, slideTo: 700 });
    this.#tone(900, 0.12, 0.2, { type: 'sawtooth', vol: 0.05, slideTo: 150 });
  }

  /** Stepping through a magic door: a quick rising shimmer. */
  warp() {
    this.#tone(300, 0, 0.12, { type: 'triangle', vol: 0.05, slideTo: 900 });
    this.#tone(600, 0.06, 0.16, { type: 'square', vol: 0.025, slideTo: 1500 });
  }
}

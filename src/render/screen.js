// A tiny software "video chip": a 320x200 canvas, palette-indexed drawing helpers and a bitmap text renderer.
import { PALETTE, SCREEN_W, SCREEN_H } from './palette.js';
import { glyph, toDrawable, GLYPH_W, GLYPH_H } from './font.js';

const ATLAS_CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

export class Screen {
  constructor(canvas, width = SCREEN_W, height = SCREEN_H) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    canvas.width = width;
    canvas.height = height;
    this.ctx = canvas.getContext('2d', { alpha: width === SCREEN_W && height === SCREEN_H ? false : true });
    this.ctx.imageSmoothingEnabled = false;
    this.atlases = new Map();
  }

  #atlas(color) {
    let atlas = this.atlases.get(color);
    if (atlas) return atlas;
    atlas = makeCanvas(ATLAS_CHARS.length * GLYPH_W, GLYPH_H);
    const g = atlas.getContext('2d');
    g.fillStyle = PALETTE[color];
    [...ATLAS_CHARS].forEach((ch, i) => {
      glyph(ch).forEach((bits, row) => {
        for (let col = 0; col < GLYPH_W; col++) {
          if (bits & (1 << col)) g.fillRect(i * GLYPH_W + col, row, 1, 1);
        }
      });
    });
    this.atlases.set(color, atlas);
    return atlas;
  }

  clear(color = 0) {
    this.rect(0, 0, this.width, this.height, color);
  }

  /** Filled ellipse drawn as scanlines, so edges stay crisp. */
  ellipse(cx, cy, rx, ry, color) {
    for (let dy = -ry; dy <= ry; dy++) {
      const half = Math.round(rx * Math.sqrt(1 - (dy * dy) / (ry * ry + 0.0001)));
      this.rect(cx - half, cy + dy, half * 2 + 1, 1, color);
    }
  }

  rect(x, y, w, h, color) {
    this.ctx.fillStyle = PALETTE[color];
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  /** Bresenham line drawn with a square pen of `thick` pixels. */
  line(x0, y0, x1, y1, color, thick = 1) {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const ex = Math.round(x1);
    const ey = Math.round(y1);
    const dx = Math.abs(ex - x);
    const dy = -Math.abs(ey - y);
    const sx = x < ex ? 1 : -1;
    const sy = y < ey ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.rect(x, y, thick, thick, color);
      if (x === ex && y === ey) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  /** Runs `draw` with all output clipped to the given rectangle. */
  clipped(x, y, w, h, draw) {
    const g = this.ctx;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    draw();
    g.restore();
  }

  /** One-pixel outline. */
  frame(x, y, w, h, color) {
    this.rect(x, y, w, 1, color);
    this.rect(x, y + h - 1, w, 1, color);
    this.rect(x, y, 1, h, color);
    this.rect(x + w - 1, y, 1, h, color);
  }

  /** Draws a pre-rendered sprite canvas. */
  blit(canvas, x, y) {
    this.ctx.drawImage(canvas, Math.round(x), Math.round(y));
  }

  /** Draws text at pixel position; returns the x just after it. */
  text(str, x, y, color, { shadow = null } = {}) {
    const drawable = toDrawable(str);
    if (shadow !== null) this.text(drawable, x + 1, y + 1, shadow);
    const atlas = this.#atlas(color);
    let cx = Math.round(x);
    const cy = Math.round(y);
    for (const ch of drawable) {
      const idx = ch.charCodeAt(0) - 32;
      if (idx > 0 && idx < ATLAS_CHARS.length) this.ctx.drawImage(atlas, idx * GLYPH_W, 0, GLYPH_W, GLYPH_H, cx, cy, GLYPH_W, GLYPH_H);
      cx += GLYPH_W;
    }
    return cx;
  }

  textCentered(str, cx, y, color, opts) {
    const w = toDrawable(str).length * GLYPH_W;
    return this.text(str, cx - Math.floor(w / 2), y, color, opts);
  }

  /** Text scaled up by an integer factor (for titles); each font pixel becomes a scale x scale block. */
  textScaled(str, x, y, color, scale, { shadow = null } = {}) {
    const drawable = toDrawable(str);
    if (shadow !== null) this.textScaled(drawable, x + scale, y + scale, shadow, scale);
    const atlas = this.#atlas(color);
    const size = GLYPH_W * scale;
    let cx = Math.round(x);
    for (const ch of drawable) {
      const idx = ch.charCodeAt(0) - 32;
      if (idx > 0 && idx < ATLAS_CHARS.length) this.ctx.drawImage(atlas, idx * GLYPH_W, 0, GLYPH_W, GLYPH_H, cx, Math.round(y), size, GLYPH_H * scale);
      cx += size;
    }
    return cx;
  }

  textScaledCentered(str, cx, y, color, scale, opts) {
    const w = toDrawable(str).length * GLYPH_W * scale;
    return this.textScaled(str, cx - Math.floor(w / 2), y, color, scale, opts);
  }

  /** A bevel-less C64-style box: filled with a border line. */
  box(x, y, w, h, fill, border) {
    this.rect(x, y, w, h, fill);
    if (border !== null && border !== undefined) this.frame(x, y, w, h, border);
  }
}

/** Greedy word wrap into lines of at most `cols` characters. Long words are hard-split. */
export function wrapText(str, cols) {
  const words = toDrawable(str).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (let word of words) {
    while (word.length > cols) {
      if (line) {
        lines.push(line);
        line = '';
      }
      lines.push(word.slice(0, cols - 1) + '-');
      word = word.slice(cols - 1);
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= cols) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function ellipsise(str, cols) {
  const s = toDrawable(str);
  return s.length <= cols ? s : `${s.slice(0, cols - 1).trimEnd()}.`;
}

/** Builds a sprite canvas from rows of palette characters ('.' = transparent, hex digit = palette index). */
export function makeSprite(rows) {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const canvas = makeCanvas(w, h);
  const g = canvas.getContext('2d');
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      g.fillStyle = PALETTE[parseInt(ch, 16)];
      g.fillRect(x, y, 1, 1);
    }
  });
  return canvas;
}

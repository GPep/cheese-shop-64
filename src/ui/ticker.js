// The title screen's tagline row: the tagline for a few seconds, then a tip scrolls through like a C64 demo
// scroller (or is shown a row at a time for reduced motion), then the tagline comes back. Pure timing; main.js owns the clock.
import { wrapText } from '../render/screen.js';

export const TICKER = Object.freeze({ taglineMs: 3500, speed: 80, pageMs: 2800, cols: 40, width: 320 });

/**
 * What the tagline row shows `t` ms into a cycle.
 * @returns {{kind:'tagline'}|{kind:'scroll', x:number, text:string}|{kind:'page', text:string}|{kind:'done'}}
 *   "done" means the tip has finished and the caller should start a new cycle.
 */
export function titleBanner(t, tip, { reduced = false } = {}) {
  if (!tip) return { kind: 'tagline' };
  if (t < TICKER.taglineMs) return { kind: 'tagline' };
  const text = `TIP: ${tip.toUpperCase()}`;
  const since = t - TICKER.taglineMs;
  if (reduced) {
    const pages = wrapText(text, TICKER.cols);
    const page = Math.floor(since / TICKER.pageMs);
    return page < pages.length ? { kind: 'page', text: pages[page] } : { kind: 'done' };
  }
  const x = Math.round(TICKER.width - (since * TICKER.speed) / 1000);
  return x + text.length * 8 < 0 ? { kind: 'done' } : { kind: 'scroll', x, text };
}

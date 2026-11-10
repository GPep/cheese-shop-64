// Where everything sits on the 320x200 screen.
export const LAYOUT = Object.freeze({
  scene: { x: 4, y: 4, w: 200, h: 100 },
  panel: { x: 208, y: 4, w: 108, h: 100 },
  dialogue: { x: 4, y: 106, w: 312, h: 64 },
  entry: { x: 4, y: 172, w: 312, h: 16 },
  hintsY: 191,
});

/** Maximum characters of the typed text visible in the entry row. */
export const ENTRY_COLS = 36;

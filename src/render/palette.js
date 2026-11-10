// The C64 palette (Pepto's measured values) plus named indexes for readable drawing code.
export const PALETTE = [
  '#000000', '#FFFFFF', '#68372B', '#70A4B2', '#6F3D86', '#588D43', '#352879', '#B8C76F',
  '#6F4F25', '#433900', '#9A6759', '#444444', '#6C6C6C', '#9AD284', '#6C5EB5', '#959595',
];

export const C = Object.freeze({
  BLACK: 0, WHITE: 1, RED: 2, CYAN: 3, PURPLE: 4, GREEN: 5, BLUE: 6, YELLOW: 7,
  ORANGE: 8, BROWN: 9, PINK: 10, DGREY: 11, MGREY: 12, LGREEN: 13, LBLUE: 14, LGREY: 15,
});

export const SCREEN_W = 320;
export const SCREEN_H = 200;

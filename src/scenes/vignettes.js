// Full-width story pictures that take over the scene and panel area while a scripted moment plays.
// A pet-hate step names one with its "scene" key (see shop.json). Add new pictures here.
import { createCage } from './cage.js';
import { createErrandVignette } from './errand-vignettes.js';

const VIGNETTES = new Map([
  ['cage1', () => createCage('one')],
  ['cage2', () => createCage('two')],
  ['vat1', () => createErrandVignette('vat', 'one')],
  ['vat2', () => createErrandVignette('vat', 'two')],
  ['toaster1', () => createErrandVignette('toaster', 'one')],
  ['toaster2', () => createErrandVignette('toaster', 'two')],
]);

/** Every id a pet-hate step may name as its "scene". */
export const VIGNETTE_IDS = [...VIGNETTES.keys()];

/** The vignette for an id, or null for an unknown id (the game then simply keeps showing the shop). */
export function createVignette(id) {
  return VIGNETTES.get(id)?.() ?? null;
}

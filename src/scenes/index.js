// Scene registry: shop.json's "scene" key selects one of these. Add a new shop's artwork here.
import { createCheeseShopScene } from './cheese-shop.js';

export const SCENES = {
  'cheese-shop': createCheeseShopScene,
};

export function createScene(id) {
  const factory = SCENES[id] ?? SCENES['cheese-shop'];
  return factory();
}

// The "Fresh in" notice board beside the cage in the vegan-cheese joke: a short list of real, rare cheeses that
// Mr Rindley has pinned up, which the player can read and then ask for. Pure logic; the cage scene draws it.
import { shuffle } from './rng.js';

export const BOARD_MAX_ROWS = 6;
export const BOARD_MAX_NAME = 15; // characters that fit on the paper

/**
 * Choose what to pin up: `board.count` cheeses from `board.ids` that the player has not asked for yet, topped up with
 * other unused rare (tier 3) cheeses if too few remain. Only names that fit the paper are used.
 * @param {() => number} rng
 * @param {{title: string, ids: string[], count?: number}} board the hate's `board` block
 * @param {object[]} items every cheese
 * @param {Set<string>} requestedIds cheeses already asked for this game
 * @returns {{title: string, names: string[]}}
 */
export function pickBoard(rng, board, items, requestedIds) {
  const want = Math.min(board.count ?? BOARD_MAX_ROWS, BOARD_MAX_ROWS);
  const usable = (item) => !!item && !requestedIds.has(item.id) && [...item.name].length <= BOARD_MAX_NAME;
  const byId = new Map(items.map((i) => [i.id, i]));
  const chosen = shuffle(rng, board.ids.map((id) => byId.get(id)).filter(usable)).slice(0, want);
  if (chosen.length < want) {
    const taken = new Set(chosen.map((i) => i.id));
    const spare = items.filter((i) => i.tier === 3 && usable(i) && !taken.has(i.id));
    chosen.push(...shuffle(rng, spare).slice(0, want - chosen.length));
  }
  return { title: board.title, names: chosen.map((i) => i.name) };
}

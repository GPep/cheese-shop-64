// Decides when the shopkeeper interrupts with a "special offer", which one, and whether the player judged it correctly.
import { pick } from './rng.js';

/** The offer is "would you like to buy it?": REAL means yes (buy it), INVENTED means no (decline). */
export const BluffChoice = Object.freeze({ REAL: 'real', INVENTED: 'invented' });

const DEFAULTS = { chance: 0.25, minGap: 2, maxPerRound: 1, minRequestIndex: 2, minRound: 1 };

export class BluffDirector {
  /**
   * @param {{id:string,name:string,real:boolean,cheeseId?:string}[]} offers
   * @param {object} config chance, minGap, maxPerRound, minRequestIndex (cheeses named in the round before an offer
   *   can come), minRound (no offers in earlier rounds)
   * @param {() => number} rng
   */
  constructor(offers, config, rng) {
    this.offers = offers;
    this.config = { ...DEFAULTS, ...(config ?? {}) };
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.usedOfferIds = new Set();
    this.offersThisRound = 0;
    this.requestsSinceOffer = Infinity;
  }

  startRound() {
    this.offersThisRound = 0;
  }

  /** Call once per valid (non-final) request, before shouldOffer(). */
  noteRequest() {
    this.requestsSinceOffer += 1;
  }

  #pool(requestedIds) {
    return this.offers.filter((o) => !this.usedOfferIds.has(o.id) && !(o.real && o.cheeseId && requestedIds.has(o.cheeseId)));
  }

  /** @param {{round?:number, requestIndex:number, required:number, requestedIds:Set<string>}} state */
  shouldOffer({ round, requestIndex, required, requestedIds }) {
    const c = this.config;
    if (round !== undefined && round < c.minRound) return false;
    if (requestIndex < c.minRequestIndex) return false;
    if (requestIndex >= required) return false; // never on the request that would be sold
    if (this.offersThisRound >= c.maxPerRound) return false;
    if (this.requestsSinceOffer < c.minGap) return false;
    if (this.#pool(requestedIds).length === 0) return false;
    return this.rng() < c.chance;
  }

  /** Returns an unused offer (real offers the player already requested are excluded) and records it. */
  takeOffer(requestedIds = new Set()) {
    const offer = pick(this.rng, this.#pool(requestedIds));
    if (!offer) return null;
    this.usedOfferIds.add(offer.id);
    this.offersThisRound += 1;
    this.requestsSinceOffer = 0;
    return offer;
  }

  /** The player is right when they say REAL to a real cheese or INVENTED to a fictional one. */
  static resolve(offer, choice) {
    const correct = (choice === BluffChoice.REAL) === Boolean(offer.real);
    return { correct, real: Boolean(offer.real) };
  }
}

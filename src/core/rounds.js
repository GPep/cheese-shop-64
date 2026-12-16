// How many distinct items each round asks for. A shop either lists `tiers` (flat stretches of rounds, such as
// 5 each for rounds 1-9, then 7 each for rounds 10-15) or uses the original linear ramp of `start` plus `step` per round.

/** @param {{tiers?: {from:number, required:number}[], start?: number, step?: number}} rounds */
export function requiredForRound(rounds, round) {
  const tiers = rounds?.tiers;
  if (Array.isArray(tiers) && tiers.length > 0) {
    let required = tiers[0].required;
    for (const tier of tiers) if (round >= tier.from) required = tier.required;
    return required;
  }
  return rounds.start + (round - 1) * rounds.step;
}

/** The tier that begins at this round (after round 1) and has a `raise` speech, or null. */
export function raiseTierAt(rounds, round) {
  if (round <= 1) return null;
  return rounds?.tiers?.find((tier) => tier.from === round && tier.raise) ?? null;
}

// Pure scoring helpers. All numbers come from the shop definition (scoring block).

export function roundPoints(round, scoring) {
  return scoring.roundPoints * round;
}

export function tierBonus(tier, scoring) {
  return scoring.tierBonus?.[String(tier)] ?? 0;
}

/** The final requested item of a round is the one that gets sold; popular items earn a bigger bonus. */
export function scoreRoundComplete({ round, tier }, scoring) {
  const base = roundPoints(round, scoring);
  const bonus = tierBonus(tier, scoring);
  return { base, bonus, total: base + bonus };
}

/** A correct bluff call wins the round outright. */
export function scoreBluffWin({ round }, scoring) {
  const base = roundPoints(round, scoring);
  const bonus = scoring.bluffBonus ?? 0;
  return { base, bonus, total: base + bonus };
}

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

/** Beating the lookalike shopkeeper wins the round, with a bonus for every heart left. */
export function scoreBonusWin({ round, hearts }, scoring) {
  const base = roundPoints(round, scoring);
  const bonus = (scoring.bonusWin ?? 0) + Math.max(0, hearts) * (scoring.heartBonus ?? 0);
  return { base, bonus, total: base + bonus };
}

/** A correct bluff call wins the round outright. */
export function scoreBluffWin({ round }, scoring) {
  const base = roundPoints(round, scoring);
  const bonus = scoring.bluffBonus ?? 0;
  return { base, bonus, total: base + bonus };
}

/** Fetching a cheese from the stockroom: a flat award, a bonus per life left and per crumb eaten, and the usual bonus for a popular prize. Not a round. */
export function scoreMazeWin({ tier, lives, crumbs }, scoring) {
  const base = scoring.mazePoints ?? 0;
  const bonus = tierBonus(tier, scoring) + Math.max(0, lives) * (scoring.lifeBonus ?? 0) + Math.max(0, crumbs) * (scoring.crumbPoints ?? 0);
  return { base, bonus, total: base + bonus };
}

/** Crumbs are worth something even when the mice win. */
export function scoreCrumbs(crumbs, scoring) {
  return Math.max(0, crumbs) * (scoring.crumbPoints ?? 0);
}

/** Coaxing a product out of a lookalike shopkeeper: a flat award, plus the usual bonus for a popular one. Not a round. */
export function scoreErrandWin({ tier }, scoring) {
  const base = scoring.errandPoints ?? 0;
  const bonus = tierBonus(tier, scoring);
  return { base, bonus, total: base + bonus };
}

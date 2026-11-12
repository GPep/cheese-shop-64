// Text normalisation and fuzzy-distance helpers (no DOM, no dependencies).

export function stripAccents(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Letters that Unicode decomposition leaves alone, mapped to what people type on an ASCII keyboard.
const LETTER_FOLDS = { ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
const LETTER_FOLD_RE = new RegExp(`[${Object.keys(LETTER_FOLDS).join('')}]`, 'g');

// Lowercase, strip accents, fold letters like ø/ß, drop apostrophes, turn all other punctuation into spaces, collapse whitespace.
export function normalise(input) {
  return stripAccents(String(input ?? ''))
    .toLowerCase()
    .replace(LETTER_FOLD_RE, (c) => LETTER_FOLDS[c])
    .replace(/&/g, ' and ')
    .replace(/['\u2018\u2019`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function squash(normalised) {
  return normalised.replace(/ /g, '');
}

const LEADING_FILLER = [
  /^(?:(?:hello|hi|hey|hullo|good (?:morning|afternoon|day|evening)|um+|uh+|er+|erm|ah+|oh+|well|right|okay|ok|so)\s+)+/,
  /^(?:do you (?:have|sell|stock|got)|have you (?:got|any)|you (?:got|have) any|got any|have you|is there any)\s+/,
  /^(?:(?:i|we) (?:would|will|shall|want|wanna|need|d|ll)?\s*(?:like|want|need|have|take|try|ask for|order|buy)(?: to (?:have|buy|try|order))?)\s+/,
  /^(?:(?:id|ill|ive) (?:like|have|take|want|try|order|buy))\s+/,
  /^(?:can|could|may|might) (?:i|we) (?:please )?(?:have|get|buy|order|try|see|take)\s+/,
  /^(?:give me|gimme|get me|fetch me|bring me|sell me|let me have|lets have|how about|what about|try)\s+/,
  /^(?:please\s+)+/,
  /^(?:(?:a|an|some|any|the|one|another|more)\s+)+/,
  /^(?:(?:a|an|the|some)?\s*(?:bit|piece|slice|wedge|wheel|block|lump|chunk|hunk|portion|pound|half pound|kilo|ounce|quarter|nice|little|small|large|big|bag|pot|tub|slab|round|log|glass|bottle|carafe|case|magnum|loaf) of\s+)+/,
  /^(?:(?:a|an|the|some|any)\s+)+/,
];

const TRAILING_FILLER = /\s+(?:please|thanks|thank you|then|today|if you have it|if you have any|if you please|pls|plz)$/;

/**
 * Returns candidate normalised strings for lookup, most specific (original) first, most stripped last.
 * "Do you have any Cheddar cheese, please?" -> ["do you have any cheddar cheese please", ..., "cheddar cheese", "cheddar"]
 */
export function candidates(input) {
  let s = normalise(input);
  if (!s) return [];
  const out = [];
  const push = (v) => {
    if (v && !out.includes(v)) out.push(v);
  };
  push(s);
  let changed = true;
  while (changed) {
    changed = false;
    const trimmedTail = s.replace(TRAILING_FILLER, '');
    if (trimmedTail !== s) {
      s = trimmedTail;
      changed = true;
    }
    for (const re of LEADING_FILLER) {
      const next = s.replace(re, '');
      if (next !== s && next.length > 0) {
        s = next;
        changed = true;
      }
    }
    if (changed) push(s);
  }
  const lastCheese = /\s+cheese$/;
  const base = out[out.length - 1];
  if (lastCheese.test(base)) push(base.replace(lastCheese, ''));
  return out;
}

// Damerau-Levenshtein (optimal string alignment) distance with an early-out bound.
export function distance(a, b, max = Infinity) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = new Array(lb + 1).fill(0);
  let prev = new Array(lb + 1);
  let cur = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[lb];
}

// {placeholder} substitution; unknown placeholders are left untouched.
export function format(template, vars = {}) {
  return String(template).replace(/\{(\w+)\}/g, (m, key) => (key in vars ? String(vars[key]) : m));
}

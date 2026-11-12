// Checks one errand file against the data rules: `node tools/check-errand.mjs data/shops/cheese-shop/errand-wine.json`
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadShop } from '../src/data/loader.js';
import { Matcher } from '../src/core/matcher.js';
import { nodeReader, shopsDir } from './node-reader.mjs';
import { BANNED_PHRASES } from './validate-data.mjs';
import { validateErrand } from './validate-errands.mjs';

const file = process.argv[2];
if (!file) {
  console.error('usage: node tools/check-errand.mjs <errand.json>');
  process.exit(2);
}
const def = JSON.parse(await readFile(resolve(file), 'utf8'));
const bundle = await loadShop('cheese-shop', nodeReader(shopsDir));
const result = validateErrand(def, {
  cheeseIds: new Set(bundle.items.map((i) => i.id)),
  cheeseMatcher: new Matcher(bundle.items, bundle.categories, bundle.config.petHates ?? []),
  mainExcuses: bundle.excuses,
  banned: BANNED_PHRASES,
  killRound: bundle.config.rounds?.killScreen,
  petHateIds: new Set((bundle.config.petHates ?? []).map((h) => h.id)),
});
console.log(JSON.stringify(result.stats));
for (const w of result.warnings) console.log(`  warn  ${w}`);
for (const e of result.errors) console.log(`  ERROR ${e}`);
console.log(`${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
process.exitCode = result.errors.length ? 1 : 0;

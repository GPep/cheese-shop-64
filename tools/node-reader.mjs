// Node-only JSON reader (tests and tools). Browsers use browserReader() from src/data/loader.js.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const shopsDir = join(repoRoot, 'data', 'shops');

export function nodeReader(base = shopsDir) {
  return async function readJson(path) {
    return JSON.parse(await readFile(join(base, path), 'utf8'));
  };
}

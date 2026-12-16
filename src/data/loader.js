// Loads a shop's JSON data into a "bundle" for the game core. Environment-agnostic: pass in a reader.

/** Reader for browsers: fetches JSON relative to the page. */
export function browserReader(base = 'data/shops/') {
  return async function readJson(path) {
    const response = await fetch(base + path, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Could not load ${base}${path} (${response.status})`);
    return response.json();
  };
}

export async function loadShopIndex(readJson) {
  return readJson('index.json');
}

/**
 * @param {string} shopId folder name under data/shops/
 * @param {(path:string) => Promise<any>} readJson path is relative to data/shops/
 */
export async function loadShop(shopId, readJson) {
  const at = (file) => `${shopId}/${file}`;
  const config = await readJson(at('shop.json'));
  const files = config.files;
  const excuseFiles = Array.isArray(files.excuses) ? files.excuses : [files.excuses];
  const errandFiles = files.errands ?? [];
  const mazeFiles = files.mazes ?? [];
  const optional = (file) => (file ? readJson(at(file)) : Promise.resolve(null));
  const [itemsDoc, bluffsDoc, lines, excuseParts, bonusDoc, riddlesDoc, tips, errands, mazes, ...excuseDocs] = await Promise.all([
    readJson(at(files.items)),
    readJson(at(files.bluffs)),
    readJson(at(files.lines)),
    optional(files.excuseParts),
    optional(files.bonus),
    optional(files.riddles),
    optional(files.tips),
    Promise.all(errandFiles.map((f) => readJson(at(f)))),
    Promise.all(mazeFiles.map((f) => readJson(at(f)))),
    ...excuseFiles.map((f) => readJson(at(f))),
  ]);
  return {
    config,
    items: itemsDoc.items,
    categories: itemsDoc.categories ?? [],
    excuses: excuseDocs.flatMap((d) => d.excuses),
    excuseParts,
    offers: bluffsDoc.offers,
    bonus: bonusDoc,
    riddles: riddlesDoc?.riddles ?? [],
    tips,
    errands,
    mazes,
    lines,
  };
}

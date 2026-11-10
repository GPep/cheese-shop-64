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
  const [itemsDoc, bluffsDoc, lines, excuseParts, ...excuseDocs] = await Promise.all([
    readJson(at(files.items)),
    readJson(at(files.bluffs)),
    readJson(at(files.lines)),
    files.excuseParts ? readJson(at(files.excuseParts)) : Promise.resolve(null),
    ...excuseFiles.map((f) => readJson(at(f))),
  ]);
  return {
    config,
    items: itemsDoc.items,
    categories: itemsDoc.categories ?? [],
    excuses: excuseDocs.flatMap((d) => d.excuses),
    excuseParts,
    offers: bluffsDoc.offers,
    lines,
  };
}

# Errand data verification

Covers `errand-wine.json` (Wineley's Wine Merchants, after round 7) and `errand-bread.json` (Crumbley's Bakery, after round 15).

Both files pass `node tools/check-errand.mjs <file>` with 0 errors and 0 warnings, and `npm run validate` reports 0 errors across the whole shop. The checker enforces:

- every product name and alias is unique and none collides with a cheese id, name or alias;
- no product reads as a family word ("red wine", "bread") or a pet-hate word;
- excuse, premise and wording uniqueness, including against the main cheese bank and the other errand;
- every line group is present, with its required placeholders, and fits the dialogue box.

Product names and origins are checked against reference sources, not recalled from memory. The `sources` array in each file lists the pages used.

## Wine (`errand-wine.json`)

- **Catalogue:** 100 products (20 tier 1, 40 tier 2, 40 tier 3) across 31 category words.
- **Sources:** Wikipedia (about 90 grape and wine articles), Wine Folly (Xinomavro), Wiktionary ("cab sav", "champers") and Wine Enthusiast (Pet-Nat). 11 URLs are recorded in `sources`.
- **Merged as one item with aliases:** Syrah/Shiraz, Pinot Gris/Grigio/Grauburgunder/Rulander, Primitivo/Zinfandel, Garnacha/Grenache, Monastrell/Mataro/Mourvedre, Alvarinho/Albarino, Eiswein/Icewine, Durif/Petite Sirah, Carignane/Mazuelo/Carignano, Cinsaut/Cinsault, Moscato/Moscatel/Muscat.
- **Excluded:**
  - Pecorino, because it collides with a cheese category.
  - Claret, Chianti Classico, Beaujolais Nouveau, Moscato d'Asti and Tokaji Aszu, because they duplicate an item already in the list.
  - Cannonau, because it is a DOC rather than a grape.
  - "Rolle", "Tokay", "Xynomavro" and "Carinena" as aliases, because they are ambiguous or unconfirmed.
  - Bare aliases such as "cabernet", "pinot", "chenin" and "gruner".
- **Judgement calls:** Rose has no "rose" category word, since it is a specific style. `country` is the origin or best-known producer, and "Various" for styles such as Rose. Petite Sirah is kept, with some risk of overlapping the Peloursin/Syrah naming.

## Bread (`errand-bread.json`)

- **Catalogue:** 94 products (22 tier 1, 33 tier 2, 39 tier 3) across 33 category words.
- **Sources:** Wikipedia (List of breads, List of British breads, List of bread rolls, Viennoiserie, Matzah, Pain au chocolat), plus about 110 per-item intro extracts. Britannica returned 403 and was not used.
- **Merged as aliases:** bap into bread roll; roti into chapati; grissini into breadsticks; split tin and pan loaf into tin loaf; bao into baozi; cozonac and kozunak into tsoureki; matzo, matzos and matzot into matzah; buttery and Aberdeen roll into rowie. Granary and malthouse are aliases of malted grain bread, as granary is a proprietary flour name. Brown bread, bun, rolls and muffin are categories, not aliases.
- **Excluded:**
  - Cheese-named breads and scones.
  - Texas toast, because toast is a category.
  - Pikelet, Staffordshire oatcake, hardtack, crackers, fried doughs, dosa and appam, as ambiguous or not bread.
  - Soul cake and Colston bun, as religious or controversial.
  - Pide and rieska, which have no standalone page.
  - Lancashire oven bottom and Devonshire split, as weakly sourced.
  - Michetta, kifli, boule and a few others, trimmed for length.
- **Judgement calls:** the origin country for some items is generic ("Worldwide", "Levant", "Balkans"). "Ancient Egypt" for sourdough is the least certain entry.

## Humour

Each file has 40 excuses, written to be dry, surreal, dark and sarcastic, and to get bleaker as the errand goes on (levels 1 to 4). They are original: the validator rejects anything on the deny-list of recognisable comedy lines, and the same premise is never used twice anywhere in the game.

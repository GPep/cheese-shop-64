# items.json verification notes

Date: 2026-11-10 (expanded for the 10-round game the same day). File: `data/shops/cheese-shop/items.json` (310 cheeses: tier 1 = 22, tier 2 = 64, tier 3 = 224; 38 categories).

## Sources actually fetched

- Wikipedia "List of cheeses": https://en.wikipedia.org/wiki/List_of_cheeses (page fetch, then full wikitext via the MediaWiki API)
- Wikipedia list pages (wikitext via https://en.wikipedia.org/w/api.php): List of French / British / Irish / Italian / Italian PDO / Spanish / Swiss / Greek PDO / Dutch / German / American / Polish / Norwegian / Bosnia and Herzegovina cheeses; List of European cheeses with protected geographical status (the EU PDO/PGI/TSG register as mirrored on Wikipedia); List of Portuguese food and drink products with protected status; Cheeses of Mexico; Canadian cheese; Serbian cheeses; Argentine cheese; List of Levantine cheeses; Georgian cheese; Tibetan cheese; Egyptian cheese; Swiss cheeses and dairy products.
- ~250 individual Wikipedia articles (existence, lead paragraph, infobox country, and every alias checked against article text or the list pages above); the three Aus/NZ articles Whitestone Cheese, King Island Dairy, Pyengana.
- https://cheese.help/articles/anz-cheeses/ (Gippsland Blue, Pyengana Cheddar, King River Gold, Kervella Affine, Windsor Blue, Airedale)
- https://www.ilovecheese.co.uk/cheeses-of-the-world/australian-and-new-zealand-cheeses/ (the same Aus/NZ cheeses plus Polkolbin and Woodside Cabecou; independent second source)

Consulted via web search snippets (not fetched in full): cambridgecheese.com and anycheese.com (Monte Enebro); caseo.app and st-mang.com (Romadur); toprecepty.cz and milujivareni.cz (Niva); Wikipedia "Kalari cheese" and dailyexcelsior.com (Kalari).

## Tier rules

- Tier 1 (22): everyday supermarket and sandwich cheeses most people can name (cheddar, mozzarella, brie, feta, cream cheese ...).
- Tier 2 (64): well known in cheese shops and on restaurant menus, or major national and PDO cheeses; includes the remaining contract list A ids.
- Tier 3 (224): specialist, regional or rare. All 33 contract list B ids are tier 3.

## Round-10 expansion (266 to 310)

Finishing round 10 needs 275 distinct cheeses (5 + 10 + ... + 50), so 44 more were added, giving 35 spare for the player. Each was checked on 2026-11-10 against its English Wikipedia article (existence, lead paragraph, infobox country) via the MediaWiki API, and every alias was checked against the article text. All are tier 3.

- France (AOC/PDO): Bleu des Causses, Rocamadour, Chabichou du Poitou, Pélardon, Brocciu, Chevrotin, Bleu du Vercors-Sassenage, Mâconnais, Charolais, Pouligny-Saint-Pierre.
- Spain: Gamonéu, San Simón da Costa, Picón Bejes-Tresviso. Greece: Formaela, Batzos, Katiki Domokou.
- Italy: Bra, Raschera, Caciotta, Casciotta d'Urbino, Quartirolo Lombardo, Valtellina Casera, Canestrato.
- England: Buxton Blue, Harbourne Blue, Lymeswold, Waterloo, Hereford Hop, Sussex Slipcote.
- Austria, Germany, Switzerland: Tiroler Graukäse, Vorarlberger Bergkäse, Weißlacker, Berner Alpkäse.
- Nordic: Hushållsost, Fynbo, Maribo, Nøkkelost.
- Central and south-east Europe: Oštiepok, Bundz, Gołka, Sharr (Kosovo), Vlašić (Bosnia and Herzegovina).
- United States: Cougar Gold, Pinconning.

Judgement calls for this batch:

- Lymeswold is a real English cheese that was made only from 1982 to 1992 (Wikipedia). It is kept because players can still plausibly name it.
- Alias "formaella" is a transliteration variant (Wikipedia spells it "Formaela"). "Bra tenero" was dropped because Wikipedia does not attest it.
- Tiroler Graukäse is the PDO name; the Wikipedia article is "Tyrolean grey cheese", which is an alias along with "graukäse".
- Weißlacker, Nøkkelost and Gołka need letters that Unicode accent-stripping leaves alone, so `normalise()` in `src/core/text.js` now also folds ß, ø, æ, œ, ł, đ, ð, þ and ı (this also fixes "samso" not matching Samsø).
- Considered and rejected: Guda (one letter from Gouda, so a typo would silently be counted as a different cheese), Tenili and Cooleeney (the Wikipedia article covers a farm's range), Tintern (flavoured Cheddar), Trappista (a Port Salut style already covered), Murazzano (the Wikipedia article is the village), Boursault (the article is the commune), Arzúa-Ulloa, Queso de La Serena, Cotherstone, Ogleshield, Wigmore, Barkham Blue, Svecia, Maytag Blue and others whose Wikipedia titles did not resolve in the quick probe.

## Entries without a dedicated Wikipedia article (sourced elsewhere)

- Bitto, Tunworth, Yorkshire Blue, Tolminc, Tiroler Bergkäse, Bouhezza, Romadur: appear in the Wikipedia list pages above (Tolminc and Tiroler Bergkäse are on the EU PDO list). Romadur additionally confirmed by caseo.app and st-mang.com.
- Monte Enebro (Spain): two retailer/cheese-guide pages only.
- Niva (Czech Republic): confirmed by two Czech food sites. The name is also used in Slovakia; the Czech Republic holds the EU-protected "Jihočeská niva".
- Gippsland Blue, Pyengana Cheddar, King River Gold, Kervella Affine, Polkolbin, Woodside Cabecou, Airedale: two non-Wikipedia sources each. Lower confidence than the rest, but they are real, commercially sold cheeses. Windsor Blue is also on Wikipedia's Whitestone Cheese article.

## Dropped

- Candidates dropped as weakly sourced or brand-like: Ayibe, Kemariya, Imsil (Korea), Mycella, Kashar, Quark, Pepper Jack, Colby-Jack, cheese curds, Leerdammer, Boursin.
- Aliases dropped because I could not verify them: "tobermory cheddar", "kradi", "romadour", "tome de savoie", "adygea cheese", "latvian midsummer cheese", "maltese cheeselets", "vella dry jack".

## Flagged / judgement calls

- The contract says list A has 47 ids; it actually lists 40. All 40 are present, as are all 33 list B ids.
- Muenster (US) is an alias of Munster (the French cheese), not a separate item.
- Country calls: Limburger = Belgium (Herve origin, Wikipedia says "Low Countries and Germany"); Cambozola = Germany; Vacherin Mont d'Or = Switzerland (also made in France); Labneh = Lebanon (made across the Levant); Akkawi, Nabulsi, Jibneh Arabieh = Palestine; Cottage Cheese and Cream Cheese = United States; Teleme = Turkey (the Californian Teleme is a different product); Tilsit = Germany (origin is now in Russia); Maredsous = Belgium (Wikipedia infobox says France, its own lead says Belgium).
- Labneh's Wikipedia article is "Strained yogurt"; it is kept because it is sold and listed as a cheese. Brie de Melun, Herve, Fiore Sardo, Ricotta Salata, Single Gloucester and Cotswold redirect to broader articles but are separately named cheeses (several are separate PDOs).
- "Drunken goat" (Murcia al Vino) and "swiss cheese" (Emmental) are marketing/common names rather than formal synonyms; "churpi", "wagassi" and "anthotiro" are transliteration variants. Kept because they are in real use.
- Fictional bluff names should be checked against all 310 names and aliases, not only the contract lists. The 28 fictional names were re-checked (exact and fuzzy) after the round-10 expansion: no collisions.

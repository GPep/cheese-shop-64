# Cheese Shop 64

A retro browser game in the style of the Commodore 64. You are the customer in a cheese shop. Name cheese after cheese, never the same one twice, until the cheesemonger runs out of excuses and has to sell you something.

Plain JavaScript (ES modules), drawn on a 320x200 canvas with a 16-colour C64 palette and bitmap text. No framework, no build step and no backend: it is a static site.

## Play

Browsers will not load the game data from a `file://` page, so serve the folder rather than double-clicking `index.html`. Node 20 or newer is all you need:

```bash
npm start
```

Then open <http://localhost:8080>. (Set `PORT` to use another port. Any static server works equally well, for example `python -m http.server 8080`.)

### How the game works

- **Rounds.** Round 1 needs 5 different cheeses, round 2 needs 10, round 3 needs 15, and so on (+5 each time) up to round 10, which needs 50. Name the last one and the cheesemonger gives up and sells it to you. Clearing all 10 rounds takes 275 different cheeses, and the database holds 310.
- **The kill screen.** Like the famous Donkey Kong level 22, the game cannot be beaten: win round 10 (by naming the 50th cheese, or by judging a special offer correctly) and you have run the shop out of cheese. The picture glitches and tears, fills with garbage characters, then drops to a fake C64 BASIC prompt reporting `?OUT OF CHEESE ERROR IN 275`. `Enter` or a tap skips ahead a stage (ignored for the first moment, so a held key cannot skip it); the game-over screen then says KILL SCREEN, and your score goes on the high-score table as usual. Players who set "reduce motion" skip the flashing glitch and start at the BASIC screen.
- **No repeats.** A cheese you have asked for is gone for the whole playthrough, across rounds too. Aliases count as the same cheese (Emmental / Emmenthal / Swiss cheese). A near-miss spelling gets a "did you mean...?" question, answered with Y or N, instead of being silently counted or rejected. Names the shop does not recognise, repeats and whole families ("blue cheese") cost you nothing, so you can try again.
- **Scoring.** 100 points per round number for finishing it, plus a bonus for the cheese that gets sold: 300 for a popular tier-1 cheese (Cheddar, Stilton, Mozzarella...), 150 for a well-known one, 50 for an obscure one. Save a popular cheese for last.
- **Special offers.** Now and then the cheesemonger interrupts with a special: is the cheese REAL, or INVENTED? Judge it correctly and you win the round (plus a bonus); get it wrong and the game is over. Every offer is explained afterwards. There are 60 real (and obscure) cheeses and 60 carefully checked invented ones in the pool.
- **Excuses.** Mr Rindley's humour is dry, surreal, satirical, dark and sarcastic, and it gets steadily worse as the game goes on. Every refusal is an original excuse that is never repeated, and the same comic premise is never reused, within a playthrough. Excuses come in four levels (dry, sour, grim, abyss) and the level climbs across the whole game, not just within a round, so round 1 is mild irritation and round 10 is existential dread. His other lines (greetings, "I don't know that cheese", the sales, the give-ups, the game-over) escalate the same way, and at the deepest level the sales themselves turn bleak. If the authored bank were ever exhausted, a generator takes over; if that dries up too, the cheesemonger gives in.

### Controls

| Input | Action |
|---|---|
| Type + `Enter` | Ask for a cheese / skip the typing animation / continue |
| `Y` / `N` | Answer "did you mean...?" (when the entry line is empty) |
| `R` / `I` | Answer a special offer: REAL / INVENTED (when the entry line is empty) |
| `Tab` | Show every cheese you have asked for |
| `F1` | Help |
| `F2` | Sound on/off |
| `F3` | High scores (title screen, game-over screen or mid-game) |
| Type `quit` or tap `QUIT` twice | Walk out of the shop |

On a phone or tablet, tap the bottom row to bring up the keyboard; the on-screen hints and Y/N/REAL/INVENTED buttons are tappable.

Extras: `?seed=123` in the URL makes a playthrough deterministic (handy for testing and sharing).

### High scores

The game keeps a top-10 table. When a game ends with a score that makes the table, a name row appears on the game-over screen: type up to 10 characters (your last name is pre-filled and selected, so typing replaces it) and press `Enter` or tap `SAVE`; `Esc` or `SKIP` leaves the table alone. The table then opens with your new entry flashing. Ties are ranked by rounds won, then cheeses named, then whoever got there first, and a score of 0 never qualifies.

Scores are stored in the player's own browser (`localStorage`), one table per shop under `cheeseShop64.scores.<shop-id>`, so a static site needs no backend. That also means the table is per device and is not shared between players; an online leaderboard would need a server and is not part of this prototype. To clear it, run `localStorage.removeItem('cheeseShop64.scores.cheese-shop')` in the browser console.

## Test

```bash
npm test
```

Uses Node's built-in test runner (`node --test`), so there is nothing to install. The game logic lives in `src/core/` and has no DOM dependencies, so it is tested directly:

| File | Covers |
|---|---|
| `test/matcher.test.js` | aliases, accents, filler words, typos, confirm-vs-match, categories |
| `test/excuses.test.js` | excuses never repeat (id, text or premise), escalation levels, generator fallback, exhaustion |
| `test/bluff-scoring.test.js` | bluff scheduling and outcomes, round and tier scoring |
| `test/game.test.js` | full state machine: rounds, no-repeat across rounds, confirm flow, bluff win/lose, walk-out, determinism |
| `test/killscreen.test.js` | the round-10 kill screen: when it triggers (and when not), the 275 total, the glitch/BASIC timeline, skipping, sound cues |
| `test/highscores.test.js` | top-10 ranking, tie-breaks, name sanitising, zero scores, corrupt or unavailable storage, persistence |
| `test/data.test.js` | the shipped JSON satisfies the content contract |

### Validating the content

```bash
npm run validate
```

Checks every shop's data (also run by `npm test`): unique ids, 150+ cheeses (and enough of them to fill every round up to the kill screen) with no alias collisions, category words that are not cheeses, bluff facts and sources, fictional bluff names that do not match any real cheese, excuse length and placeholders, no duplicate excuses or comic premises across files, and a deny-list of recognisable lines from existing comedy so the excuses stay original.

## Project layout

```
index.html, css/style.css       page shell: one canvas plus a hidden text input
src/main.js                     browser app: input, game flow, drawing
src/core/                       DOM-free game logic (matcher, excuses, bluffs, scoring, state machine, high scores)
src/data/loader.js              loads a shop folder into a data bundle
src/render/                     canvas screen, palette, bitmap font
src/scenes/                     pixel-art scenes (one per shop; see index.js)
src/ui/                         dialogue box, HUD, title, game-over and kill screens
src/audio/sfx.js                Web Audio chiptune blips with a mute toggle
data/shops/index.json           list of shops
data/shops/<shop>/              shop.json, items.json, bluffs.json, excuses-*.json, excuse-parts.json, lines.json
tools/serve.mjs                 tiny zero-dependency static server (npm start)
tools/validate-data.mjs         content validator (npm run validate)
test/                           unit and data tests
```

## Adding another shop

The core never mentions cheese: it deals in "items", "excuses" and "offers", and everything shop-specific is data.

1. Copy `data/shops/cheese-shop/` to `data/shops/<new-shop>/` and edit:
   - `shop.json`: names, the monger, tunables (round size, scoring, bluff frequency) and the file list. `rounds.killScreen` is the round that ends the game with the kill screen (omit it for an endless game); if you set it, add a `killScreen` block with the `error` text (`{product}` and `{total}` are filled in), `ready` and `subtitle`. The validator checks that the item list is long enough to fill every round.
   - `items.json`: `{ id, name, aliases, tier, country }` per product, plus `categories` (family words that are not products).
   - `bluffs.json`: real and invented offers (real ones with a researched explanation and sources).
   - `excuses-*.json`, `excuse-parts.json`, `lines.json`: the shopkeeper's words (`{item}` is replaced by the product name). Each excuse has a `level` from 1 (mild) to 4 (the bleakest); the `excuses` block in `shop.json` sets how quickly the level climbs (`levelThresholds`, `withinRoundWeight`). In `lines.json`, a line group can be an array or tiers keyed by level (`{"1": [...], "4": [...]}`, falling back to the nearest tier); `soldDark` replaces `sold` for the sale at the deepest level.
2. Add it to `data/shops/index.json`.
3. Add scene artwork in `src/scenes/` and register it in `src/scenes/index.js` under the `"scene"` key used in `shop.json` (an unknown key falls back to the cheese shop scene).
4. Add an entry to `EXPECTATIONS` in `tools/validate-data.mjs` if you want shop-specific coverage rules, then run `npm run validate`.

Pick a shop with `?shop=<id>` (the default is set in `data/shops/index.json`).

## Deploy

The site is the repository root as-is: `index.html`, `css/`, `src/` and `data/`. Nothing needs building.

- **GitHub Pages:** Settings > Pages > deploy from the `main` branch, `/ (root)` folder.
- **Azure Static Web Apps:** app location `/`, no API, and leave the build/output fields empty. A Static Web Apps GitHub Action or `swa deploy .` works.
- **Netlify / Cloudflare Pages / any static host:** publish directory `.`, no build command. Or drag the folder into Netlify Drop.
- **Your own domain:** upload the files to any web server or storage bucket that serves static files, and point the domain at it. Use HTTPS so mobile browsers behave.

The game data is fetched with `fetch()`, so serve it over HTTP(S). It will not run from `file://`; the game shows a message saying so.

## Data and verification notes

- Cheese names, aliases, origin countries and the "real" bluff explanations were checked against published sources (Wikipedia's cheese lists, EU PDO/PGI registers, dairy boards and producers). The real offers list their sources in `bluffs.json`.
- Invented offers carry a `verification` note, and the validator rejects any whose name matches or nearly matches a real item in the database. Even so, the world is full of obscure cheeses: if you find an invented cheese that turns out to be real, please report it.
- All excuses, lines and pitches are original and written for this game. The tone is deliberately darker than a family show: gallows humour, bureaucratic cruelty and existential dread, but no gore, no swearing and no real people, brands or groups.

## Credits

- 8x8 bitmap font: [font8x8](https://github.com/dhepper/font8x8) by Daniel Hepper, public domain.
- Palette: the "Pepto" C64 colour set.

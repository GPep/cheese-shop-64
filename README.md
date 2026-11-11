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
- **No repeats.** A cheese you have asked for is gone for the whole playthrough, across rounds too. Aliases count as the same cheese (Emmental / Emmenthal / Swiss cheese). A near-miss spelling gets a "did you mean...?" question, answered with Y or N, instead of being silently counted or rejected. Names the shop does not recognise, repeats and whole families ("goat cheese") cost you nothing, so you can try again.
- **Scoring.** 100 points per round number for finishing it, plus a bonus for the cheese that gets sold: 300 for a popular tier-1 cheese (Cheddar, Stilton, Mozzarella...), 150 for a well-known one, 50 for an obscure one. Save a popular cheese for last.
- **Special offers.** Now and then the cheesemonger interrupts with a special: is the cheese REAL, or INVENTED? Judge it correctly and you win the round (plus a bonus); get it wrong and the game is over. Every offer is explained afterwards. There are 60 real (and obscure) cheeses and 60 carefully checked invented ones in the pool.
- **Your basket.** Every cheese the shop actually hands over goes in your basket as a purchase: the one Mr Rindley sells (or gives up and hands over) at the end of a round, a real cheese you correctly bought from a special offer, and the rare cheese you win from a bonus duel. That is at most one per round, so a full game fills the basket with up to 10 cheeses. Spotting an invented cheese wins the round but buys nothing, and a cheese you were only refused never goes in. The side panel shows a running `BASKET` count, `+` marks bought cheeses in the list, and the basket is on the game-over screen as `BOUGHT`.
- **Bonus duels.** On rounds 3, 6 and 9, at a random moment, Mr Rindley loses patience and sends you "through another door" to the other counter. A stick figure walks across the screen, a C64 tape loader loads the next shop, and you arrive in an 80s text-adventure dungeon (Castle Camembert, the Doom Curd Dungeon, the Whey Wizard Tower) where a cheesemonger who looks suspiciously like Mr Rindley challenges you to cheese riddles. Each riddle has four multiple-choice answers: get 4 right before you lose all 3 hearts. Win and he gives you a **rare or obscure cheese to keep** (always one of the tier-3 cheeses, marked `+` in your list and shown in your basket), the rest of that round is skipped, and you advance to the next round, with a score bonus for the win and for every heart you have left. Lose and you are thrown out of the shop and the game is over. Each duel gets harder and the riddles never repeat within a playthrough. A duel replaces the rest of its round (and any special offer in it), so a player who wins all three needs fewer than 275 named cheeses to reach the kill screen. The schedule, hearts, and win target are plain data in `shop.json` (see "Adding another shop").
- **Excuses.** Mr Rindley's humour is dry, surreal, satirical, dark and sarcastic, and it gets steadily worse as the game goes on. Every refusal is an original excuse that is never repeated, and the same comic premise is never reused, within a playthrough. Excuses come in four levels (dry, sour, grim, abyss) and the level climbs across the whole game, not just within a round, so round 1 is mild irritation and round 10 is existential dread. His other lines (greetings, "I don't know that cheese", the sales, the give-ups, the game-over) escalate the same way, and at the deepest level the sales themselves turn bleak. If the authored bank were ever exhausted, a generator takes over; if that dries up too, the cheesemonger gives in.
- **Mr Rindley's pet hate (spoiler, and deliberately left out of the in-game help).** Ask for plain "blue cheese" (or "bleu cheese", or just "blue") and he launches into a long rant about the blues of England, France, Italy, Denmark, Germany, Spain, Ireland and America, in the dry-to-dark voice of whichever level he has reached, before telling you to name a different cheese. The rant counts as nothing: no cheese, no points, no excuse used. Ask for "blue cheese" a **second** time anywhere in the same game, in any round, and you are thrown out of the shop and the game is over (the game-over screen says `YOU SAID BLUE CHEESE ONCE TOO OFTEN.`). Named blues such as Stilton, Danish Blue or Roquefort are ordinary requests and never earn a strike. The strike counter resets with every new game. The trigger words, the ejection subtitle and the wording are plain data (see "Adding another shop").
- **Mr Rindley's second pet hate (also a spoiler, also left out of the in-game help).** Ask for "vegan cheese" (or "vegan", "plant-based" or "dairy-free" cheese) and he asks, in a snooty, disgusted voice, whether you know what happened to the last person to ask. Then he tells you to ask him, and the picture changes to a cellar where a miserable hipster (beanie, thick black glasses, ginger beard, plaid shirt, backpack straps) sits in a cage and tells you about it. Mr Rindley then carries on with the game: the warning costs you nothing. Ask for vegan cheese a **second** time anywhere in the same game and you are put in the cage with him, dressed as a hipster of your own (man bun, green plaid, tote bag), and the game is over (`YOU ASKED FOR VEGAN CHEESE. TWICE.`). The two pet hates keep separate strike counters, so one blue cheese and one vegan cheese is survivable. The cage pictures are drawn in `src/scenes/cage.js` and the whole sequence is plain data.

### Controls

| Input | Action |
|---|---|
| Type + `Enter` | Ask for a cheese / skip the typing animation / continue |
| `Y` / `N` | Answer "did you mean...?" (when the entry line is empty) |
| `R` / `I` | Answer a special offer: REAL / INVENTED (when the entry line is empty) |
| `A`-`D` or `1`-`4` | Answer a riddle in a bonus duel (when the entry line is empty), or tap an answer button |
| `Enter` / tap | Skip the walk to the other counter |
| `Tab` | Show every cheese you have asked for (`+` = in your basket) |
| `B` (in the `Tab` list) or tap `B=BASKET` | Switch between the asked-for list and your basket |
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
| `test/matcher.test.js` | aliases, accents, filler words, typos, confirm-vs-match, categories, pet-hate words |
| `test/excuses.test.js` | excuses never repeat (id, text or premise), escalation levels, generator fallback, exhaustion |
| `test/bluff-scoring.test.js` | bluff scheduling and outcomes, round and tier scoring |
| `test/game.test.js` | full state machine: rounds, no-repeat across rounds, confirm flow, bluff win/lose, the purchase basket, the pet-hate jokes (blue-cheese rant and ejection, vegan cage and independent strike counters: tiers, persistence, reset), walk-out, determinism |
| `test/bonus.test.js` | bonus duels: scheduling (never on the final round), riddle selection and no-repeat, hearts and win target, rare-prize choice, scoring, win and lose outcomes, the prize going in the basket, determinism |
| `test/killscreen.test.js` | the round-10 kill screen: when it triggers (and when not), the 275 total, the glitch/BASIC timeline, skipping, sound cues |
| `test/highscores.test.js` | top-10 ranking, tie-breaks, name sanitising, zero scores, corrupt or unavailable storage, persistence |
| `test/data.test.js` | the shipped JSON satisfies the content contract |

### Validating the content

```bash
npm run validate
```

Checks every shop's data (also run by `npm test`): unique ids, 150+ cheeses (and enough of them to fill every round up to the kill screen) with no alias collisions, category words that are not cheeses, bluff facts and sources, fictional bluff names that do not match any real cheese, bonus duel themes (names that fit the side panel, treasure that exists in the item list and is rare, i.e. tier 3) and riddles (four distinct answers, an explanation that starts with the answer, an answer that does not leak into the question, sources), excuse length and placeholders, the optional pet-hate blocks (trigger words that are not cheese names or aliases and do not clash between hates, a drawable subtitle, warning and ending steps whose line groups exist, are written in all four tiers where they are tiered and fit the dialogue box), no duplicate excuses or comic premises across files, and a deny-list of recognisable lines from existing comedy so the excuses stay original.

## Project layout

```
index.html, css/style.css       page shell: one canvas plus a hidden text input
src/main.js                     browser app: input, game flow, drawing
src/core/                       DOM-free game logic (matcher, excuses, bluffs, bonus duels, scoring, state machine, high scores)
src/data/loader.js              loads a shop folder into a data bundle
src/render/                     canvas screen, palette, bitmap font
src/scenes/                     pixel-art scenes (one per shop; see index.js), the walk and tape-loader scene (walk.js), the duel scenes (bonus-scenes.js) and the full-width story pictures such as the cage (vignettes.js, cage.js)
src/ui/                         dialogue box, HUD, duel panel and answer buttons, title, game-over and kill screens
src/audio/sfx.js                Web Audio chiptune blips with a mute toggle
data/shops/index.json           list of shops
data/shops/<shop>/              shop.json, items.json, bluffs.json, excuses-*.json, excuse-parts.json, lines.json, bonus.json, riddles.json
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
   - Pet hates are optional jokes (omit `petHates` in `shop.json` for a shop without any). Each entry in the `petHates` array has an `id`, `words` (the whole request, once filler such as "a ... please" and a trailing "cheese" are stripped, that triggers it; it must not be the name or alias of any item, so real products still match first, and two hates cannot share a word), a `subtitle` (at most 40 characters, shown on the game-over screen), an `ending` (`ejected` or `caged`, which picks the game-over text), a `mood` for Mr Rindley while the warning plays, and two lists of steps: `warn` (the first time) and `out` (the second time, which ends the game). Every step names a `lines` group in `lines.json` and may set `who` (`monger` by default, `narrator`, or `other` for a third speaker, which needs a `title` of at most 20 characters), `pick` (`all` plays the whole group in order; `one` picks a single line, and only then may it use `{input}`, the player's own words), `cue` (a sound from `src/audio/sfx.js`) and `scene` (the id of a story picture from `src/scenes/vignettes.js` to show while the step plays; leave it out to show the shop, and an unknown id also falls back to the shop). A line group is a flat array or tiers 1-4 like the excuses, and every line has to fit the dialogue box (the validator checks all of it). The cheese shop's `blue` and `vegan` hates are worked examples.
   - Bonus duels are optional (leave out `files.bonus`, `files.riddles` and the `bonus` block in `shop.json` for a shop without them). In `shop.json`, `bonus` sets `hearts` (1-6), `riddlesToWin`, `minRequestIndex` (the earliest request in a round that a duel can interrupt) and a `schedule` of `{ round, theme, difficulty }` entries; rounds not listed have no duel, and a duel is never scheduled on the final round. `bonus.json` holds the `themes`: each has an `id`, `name`, `place` (shown on the loader), `foe` (at most 18 characters, wrapping to two lines of 12 in the side panel), `door` (at most 14), `treasure` (at least 4 item ids, all rare tier-3 cheeses; the prize is picked at random from those you have not already asked for, falling back to the rarest unused cheese) and `lines` (`send`, `arrive`, `intro`, `hit`, `miss`, `win`, `lose`, each an array or level tiers; `{answer}`, `{pick}`, `{item}`, `{round}`, `{points}` and `{hearts}` are filled in where the validator allows). `riddles.json` holds the shared riddle bank: `{ id, difficulty (1-3), question, answer, distractors (3), explanation, cheeseId?, sources }`.
2. Add it to `data/shops/index.json`.
3. To add another duel theme, add an entry to `bonus.json`, then draw its dungeon art as a new entry in `THEMES` in `src/scenes/bonus-scenes.js` under the same `id` (an unknown id falls back to the dungeon, so it never crashes), and add it to the `schedule`.
4. Add scene artwork in `src/scenes/` and register it in `src/scenes/index.js` under the `"scene"` key used in `shop.json` (an unknown key falls back to the cheese shop scene). Story pictures for pet-hate steps are registered in `src/scenes/vignettes.js`.
5. Add an entry to `EXPECTATIONS` in `tools/validate-data.mjs` if you want shop-specific coverage rules, then run `npm run validate`.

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
- The 57 duel riddles were each fact-checked by a second pass against producer, protected-designation and reference sources, and each carries its sources in `riddles.json`. About half were corrected in that pass: weakly sourced details (exact dates, folklore, "best of" claims) were reworded as "said to" / "tradition says" or removed. Some mainstream references block automated readers, so a few riddles rest on a producer site plus Wikipedia; treat the folklore ones (Caerphilly's miners, Gaperon's dowries, Mimolette's king) as legend, which is how the game words them.
- Invented offers carry a `verification` note, and the validator rejects any whose name matches or nearly matches a real item in the database. Even so, the world is full of obscure cheeses: if you find an invented cheese that turns out to be real, please report it.
- All excuses, lines and pitches are original and written for this game. The tone is deliberately darker than a family show: gallows humour, bureaucratic cruelty and existential dread, but no gore, no swearing and no real people, brands or groups.

## Credits

- 8x8 bitmap font: [font8x8](https://github.com/dhepper/font8x8) by Daniel Hepper, public domain.
- Palette: the "Pepto" C64 colour set.

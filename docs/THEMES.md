# Theme boards: the plan

*Agreed 12 December 2026. Changed 16 December 2026: Model city is a theme too, and
the first one built. Changed 28 December 2026: the Last Encore design sheet is drawn
([last-encore/sheet.html](last-encore/sheet.html), open it in a browser), and Last Encore is being built from it.
Changed 29 December 2026: the next theme is Crownmere, a medieval kingdom, with a plan of its own: [CROWNMERE.md](CROWNMERE.md) (Phase 16).*

This is Phase 10. A game can be played on different **theme boards**. A theme
changes how the game looks and what things are called. It **never changes the
rules**: prices, rents, card effects and the order of tiles are the same on
every board.

## 1. Decided

- **General**, the look the game had from the start, **was removed on 22 December
  2026** (the owner: new themes come later). The tables below still call the
  game's own tile names and cards "General".
- **Model city** has 3D characters, houses and picture cards, with the game's own
  tile names and cards. It is the only theme now, and the default. Its plan is
  [MODEL-CITY.md](MODEL-CITY.md) (Phase 11).
- **Last Encore** is a rock world tour, with its own names and cards too.
- **The host chooses** the theme for a room. On one screen it is chosen on the
  setup screen.
- **Vector art first** (SVG). Painted pictures can replace it later without
  changing the code.
- Every theme is our own: no names, logos, characters or board designs from
  other games, bands or films.

## 2. The team

| Who | GitHub | Owns |
| --- | --- | --- |
| Gaya | `RanaweeraYHGR` | All of Phase 10 since 28 December 2026: the engine, the screen and the whole Last Encore theme |
| Ravimal | `RavimalRanathunga` | Phase 13, mobile ([docs/MOBILE.md](MOBILE.md)); no Phase 10 steps since 22 December 2026 |

## 3. What a theme holds

| Part | General | Last Encore |
| --- | --- | --- |
| Title | Spinit | Last Encore |
| Tile names | today's | section 4 |
| Card decks and texts | Surprise, Treasure | Backstage Pass, Merch Crate (section 5) |
| Words | house, hotel, Jail, jail card, jail fine | amp stack, main stage, Security Room, all-access pass, security fine |
| Colours | today's | section 6 |
| Dice | flat white, cubes while rolling | black metal, orange pips |
| Pieces | today's 8 | section 6 |
| Pictures | today's icons | centre art, logo, tile and corner icons, card backs |
| Sounds | today's | the same for now (step 8.3 comes first) |

## 4. Last Encore: the board

The band is **Neon Talons**; the mascot is **Rivet**, a chrome raven. Each
colour set is one leg of their world tour. `#` is the tile's place on the
board, counting from Start.

| Leg (set) | Tiles |
| --- | --- |
| Garage Years (brown) | 1 Noisy Garage · 3 The Leaky Shed |
| Club Circuit (light blue) | 6 Blue Cellar · 8 The Neon Rat · 9 Static Lounge |
| College Halls (pink) | 11 Campus Hall · 13 The Pink Amp · 14 Union Basement |
| Summer Festivals (orange) | 16 Dustbowl Fest · 18 Marigold Field · 19 Bonfire Park |
| Theatre Run (red) | 21 Velvet Theatre · 23 Crimson Hall · 24 Ruby Playhouse |
| Coast Arenas (yellow) | 26 Harbour Arena · 27 Goldcoast Dome · 29 Lighthouse Arena |
| World Stadiums (green) | 31 Emerald Stadium · 32 Skyline Stadium · 34 Monsoon Bowl |
| Grand Finale (dark blue) | 37 Midnight Citadel · 39 The Last Stage |

| # | General | Last Encore |
| --- | --- | --- |
| 0 | Start | Opening Night |
| 10 | Jail | Security Room |
| 20 | Holiday | Day Off |
| 30 | Go to Jail | Thrown Out |
| 5, 15, 25, 35 | the 4 stations | Tour Bus, Night Train, Cargo Jet, Gear Truck |
| 12, 28 | Power Company, Water Works | Power Generator, Sound System |
| 4, 38 | Income Tax, Luxury Tax | Manager's Cut, Smashed Guitar |
| 2, 17, 33 | Treasure | Merch Crate |
| 7, 22, 36 | Surprise | Backstage Pass |

**Checked on 28 December 2026** with a web search for the band, the theme and the
names most like a real place's. Three were real and were changed: Dad's Garage
(a theatre in Atlanta), The Rusty Nail (music bars in several cities) and Sunburn
Field (Sunburn is a big festival in India). No band called Neon Talons was found, and
no place with one of the other names. Everyday names (Campus Hall, Tour Bus) weren't
searched. A search is no lawyer: look once more before launch.

## 5. Last Encore: the cards

Each card keeps the effect of the General card in the same place in its deck.

| Backstage Pass (was Surprise) | Effect |
| --- | --- |
| The crowd wants you back. Go to Opening Night. | to Start |
| The bus is leaving. Go to the Tour Bus. | to tile 5 |
| Sleep on the way. Go to the Night Train. | to tile 15 |
| Sold out tonight. Go to Velvet Theatre. | to tile 21 |
| Old friends are playing. Go to Union Basement. | to tile 14 |
| You're headlining! Go to The Last Stage. | to tile 39 |
| Feedback squeal. Go to the Sound System. | to tile 28 |
| You left your pedals behind. Go back 3 tiles. | back 3 |
| You jumped the barrier. Go to the Security Room. | to jail |
| All-access pass. Keep it to walk out of the Security Room. | jail card |
| Your song is on a game show. Collect $50. | +$50 |
| You win a songwriting prize. Collect $150. | +$150 |
| The tour bus is badly parked. Pay $15. | −$15 |
| Rehearsal room overtime. Pay $20. | −$20 |
| You're the new band leader. Pay each player $50. | pay each $50 |
| Safety check. Pay $25 per amp stack and $100 per main stage. | repairs |

| Merch Crate (was Treasure) | Effect |
| --- | --- |
| The tour begins again. Go to Opening Night. | to Start |
| Your first album goes gold. Collect $200. | +$200 |
| Best live act award. Collect $100. | +$100 |
| A fan leaves you something in their will. Collect $100. | +$100 |
| You sell an old stage jacket. Collect $50. | +$50 |
| Session work at a studio. Collect $25. | +$25 |
| The van hire refunds your deposit. Collect $20. | +$20 |
| Your drumstick sells online. Collect $10. | +$10 |
| It's your release party! Collect $10 from every player. | from each $10 |
| You lost your voice. Pay the doctor $50. | −$50 |
| Stage dive gone wrong. Pay $100. | −$100 |
| Guitar lessons for the roadie. Pay $50. | −$50 |
| Dinner for the whole crew. Pay each player $20. | pay each $20 |
| Stage repairs. Pay $40 per amp stack and $115 per main stage. | repairs |
| Caught on the roof. Go to the Security Room. | to jail |
| All-access pass. Keep it to walk out of the Security Room. | jail card |

## 6. Last Encore: the look

**The design sheet** is [last-encore/sheet.html](last-encore/sheet.html): the whole board, the cards, dice,
pieces, icons and colours on one page. `npx tsx docs/last-encore/sheet.ts` makes it from the
game's words and drawings (`client/src/themes/lastEncore/`: `art/`, `icons.ts`, `cards.ts`), all our own.

**The pieces** are one drawing each (`art/pieces/`). `npx tsx docs/last-encore/pieces.ts` makes the rest from it:
the coin, the empty coin, the piece that jumps out, and the strip of 8 frames it plays while it moves
(`pieceArt.ts` says how each one moves). **The waiting room's 3D board** is made by
`npx tsx docs/last-encore/room.ts` from the real board in a running game, in Chrome; run it again when the board changes.

**Mood:** a dark stage lit in orange and electric blue, with metal edges.

| Use | Colour |
| --- | --- |
| Page background | `#0b0d14` |
| Board | `#141826` |
| Tiles | `#1e2434` |
| Text | `#f4f1ea` |
| Main accent (buttons, pips) | `#ff6a1a` |
| Second accent | `#1fb6ff` |
| Metal edges | `#9aa3b2` |

Set colours, in board order: `#b5623a` `#4fd1e8` `#ff4f9a` `#ff9f1c`
`#e5262f` `#ffd23f` `#27c46b` `#4461f2`.

- **Pieces**, by the player's colour, each with a rim in it: guitar (red), drum kit (blue),
  tour bus (green), amplifier (orange), headphones (purple), microphone (pink), vinyl
  record (teal), Rivet (black).
- **On dark tiles** an owner's band has a thin light edge, or black's can't be seen.
- **Icons:** one for every place, as Model city has, the 4 vehicles, generator, speaker,
  the two taxes, the two decks, the 4 corners, the amp stack and the main stage.
- **Dice:** black metal with glowing orange pips. They are thrown higher and spin faster than Model city's.
- **Centre:** the logo over a stage with light beams and Rivet.
- **Cards:** a torn concert ticket for Backstage Pass, a flight case for Merch
  Crate.

## 7. How it is built

| Folder or file | Holds | Built |
| --- | --- | --- |
| `shared/src/themes.ts` | the list of themes (id and name), and `OFFERED_THEMES`, those a player can pick | yes |
| `GameSettings.themeId` | which theme a game uses: a room setting like any other | yes |
| `client/src/themes/<id>/` | each theme's look: its colours (`<id>.css`), fonts and pictures (`look.tsx`) | Model city, Last Encore; Crownmere (`kingdom`), still being made |
| `client/src/themes/game.css`, `tablet.css` | how a game is drawn in every theme, with no colour of its own | yes |
| `client/src/themes/ThemeRoot.tsx` | puts a theme on the page; `LOOKS` lists each theme's pictures | yes |
| `client/src/screens/RoomTheme.tsx` | the picker in the waiting room; its pictures are `THEME_PICTURES` in `lobbyArt.ts` | yes |
| `RoomListing.themeId` (`shared/src/protocol.ts`) | the board of each room in the home page's list of public rooms | yes |
| `client/src/screens/ThemePicker.tsx` | the picker on the one-screen setup page, with a small preview of each theme | yes |
| `shared/src/themes/<id>.ts` | each theme's words: tile names, deck names, card texts, the words for buildings and jail (`ThemeWords` in `words.ts` there says which) | Model city; Last Encore; Crownmere |
| `shared/src/words.ts` | `WORDS` lists each theme's words; `wordsOf(game)`, `tileName(game, tile)`, `deckName` and `cardText` look them up | yes |

**To add a theme's words** (as Last Encore's, 10.5):

1. Copy `shared/src/themes/city.ts` to `shared/src/themes/<id>.ts` and write the
   theme's own words in it: 40 tile names from Start, and 16 cards for each deck in the
   same order, because the card at a place keeps its effect (`shared/src/cards.ts`).
2. Add it to `WORDS`. The theme's id must be in `THEMES`; it doesn't typecheck until both are done.
3. `npm test` says what is wrong: a missing name, one name for two tiles, or a card that
   doesn't say the tile it goes to, the money it moves with the theme's sign (`money`), or the theme's words for a house and a hotel.

**To add a look:**

1. Add its id and name to `THEMES`. The server then accepts it, and the pickers
   (setup page and waiting room) offer it beside Model city, unless it is in `UNFINISHED` there too: a game can
   then be in it, for the tests and to look at, but no player is offered it until it is finished. On your own
   computer (`npm run dev`) the pickers show it all the same (`client/src/themes/pickable.ts`).
2. Make `client/src/themes/<id>/look.tsx`, a `Look` (`client/src/themes/look.ts` says
   which pictures it needs, and it gives the sets' colours and what each piece is called), and add it to `LOOKS`.
   Draw its small icon for the waiting room in `ICONS` (`client/src/screens/RoomTheme.tsx`).
   The waiting room's page takes the theme's colours too: `.room[data-picked="<id>"]` in `client/src/screens/room.css`.
3. Make its style sheet, `client/src/themes/<id>/<id>.css`: a value under `:root[data-theme="<id>"]` for every
   variable `themes/city/city.css` sets, and its dice. Import it in `main.tsx` after `game.css`, so its own rules win over the shared ones. The loading page's
   colours are the `--l-…` ones in `loading/loading.css`, under `[data-look="<id>"]`.
4. `npm test` then checks its pictures and that no variable is missing; `npm run check:browser -- --theme <id>`
   plays a game in it, and finds a tile's words that don't fit. How its dice fall is in `THROWS`
   (`client/src/game/diceTumble.ts`), what its loading page says in `client/src/loading/`, and how fast a player is fetched
   for jail in `FETCH_PACE` (`client/src/game/policeVan.ts`); who fetches them is `fetches` in its `Look`.

- The words are in `shared/` because the engine's own messages name tiles ("To
  build on …"). No rule reads a name: a tile in `BOARD` and a card in `CARDS` have none.
- A game's words are its own theme's, also on a phone, where the look is always Model
  city's: everyone in a room must be able to talk about the same tiles.
- The same in every theme for now: "station", "utility" and "Just visiting", and the pages before a
  game starts (its house rules say "jail" and "Holiday").
- Every theme has a `Look`; `useLook()` gives Model city's outside any theme.
- A game saved in a theme that no longer exists (General) goes on in the default
  one (`knownTheme`).
- The pages before an online game (home, invite, waiting room) look the same for
  everyone, in the Model city look. The theme changes only the game.
- **On a phone a game is always drawn in Model city** (8.4, the owner's choice of
  22 December 2026), whichever theme the game has: `useScreenTheme` in
  `client/src/game/usePhoneLayout.ts`. The phone layout (players along the top,
  the board, the latest news, a bar of buttons whose sheets slide up, tap the dice
  to roll) is `client/src/themes/city/phone.css` and `client/src/panels/PhoneParts.tsx`.
  A new look need not draw a phone screen.
- **No colour is written in a shared style sheet** (`styles.css`, `effects.css`, `themes/game.css`,
  `themes/tablet.css`): each is a variable, named for what it paints (`--tile-ink`, `--panel-rim`), and only shadows
  and shine in black and white are written out. `themes/colors.test.ts` checks it. `styles.css` draws the plain page
  under every theme; its own colours (`--plain-…`) mostly don't show in a game. Something a theme can't
  say with a colour (another shape) is a rule in its own style sheet.
- Values that a theme gives stand under its name; Model city's stand on the page itself, because coins, dice and
  cards also show on pages outside a game.
- Our own code and tests name a tile by its name in Model city (`tileNamed("North
  Station")`), in every theme. The admin page's sums over many games do too (`plainTileName`).

## 8. Steps and who does them

The steps, with what to build and when each is done, are Phase 10 in
[ROADMAP.md](../ROADMAP.md); tick them there. Each has a GitHub issue with the
full task list, under [#109](https://github.com/Komn-Labs/monopoly-game/issues/109).

**Sizes:** S = an evening or two · M = about a week

| Step | Issue | Who | Size | Starts after |
| --- | --- | --- | --- | --- |
| 10.1 Design sheet | #110 | Gaya | S | built 28 December 2026 |
| 10.2 Themes in the engine | #111 | Gaya | M | built 27 December 2026 |
| 10.3 Themes on the screen | #112 | Gaya | M | built 28 December 2026 |
| 10.4 Choosing a theme | #113 | Gaya | S | built 28 December 2026 |
| 10.5 Last Encore: words | #114 | Gaya | S | built 28 December 2026 |
| 10.6 Last Encore: board | #115 | Gaya | M | built 28 December 2026 |
| 10.7 Last Encore: dice, pieces, icons | #116 | Gaya | M | built 28 December 2026 |
| 10.8 Playtest | #117 | everyone | S | 10.4 to 10.7 |

## 9. Working together

- One branch and one pull request for each step, as in [CLAUDE.md](../CLAUDE.md).
- Change only your own folders. Ask before editing `styles.css`, `themes/game.css` or the engine
  while someone else's step is changing it.
- Merge `main` into your branch before opening the pull request.

## 10. To decide

- ~~Money: keep `$` on every board, or a sign for each theme?~~ Decided 29 December 2026: a theme can have its own sign.
  Crownmere shows £, the others `$`: it is `money` in the theme's words, since step 16.2.
- General's jail card says "Get out of jail free", a phrase known from another
  game. Reword it (proposed)?

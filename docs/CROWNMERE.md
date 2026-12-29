# Crownmere: the medieval theme

*Decided with the owner on 29 December 2026. This is Phase 16 in [ROADMAP.md](../ROADMAP.md).
How any theme is added is in [THEMES.md](THEMES.md), section 7; this page says what is special about this one.*

A board of a medieval kingdom: a dark navy sea, gold frames, a parchment map in the middle and a painting on every
place. It changes how the game looks and what things are called, never the rules.

![The owner's board picture](crownmere/board.webp)

## 1. Decided

- **It is called Crownmere.** The owner's picture says Crownvale, but a medieval browser game already has [that name](https://www.laxis.com/games/crownvale/).
  A search found no game called Crownmere (29 December 2026). The logo is drawn anew with the board (16.4).
- **The board picture's names and paintings are used** (section 3). Where the picture and our board differ, our board
  wins: the order of the tiles, the prices and the rents are the same in every theme.
- **Money is shown with £**, in this theme only. The amounts don't change. The sign is one of the theme's words, so a phone shows it too.
- **Eight metal miniatures** are the pieces. They keep their round base and hop from tile to tile (section 5).
- **A jailer** fetches players for the Dungeon, instead of the police van (section 6).
- **Dice of old bone** (section 7).
- **The windows** follow the [11 screens drawn on 23 December 2026](https://claude.ai/artifact/6fB6iuvM4JnjJ2kaKMmxyW),
  with this page's names, colours, pieces and dice.
- **A phone draws Model city's look** with this theme's names, as in every theme.
- **Players can't pick it until it is finished** (`UNFINISHED` in `shared/src/themes.ts`). `npm run dev` offers it, to look at.

## 2. The names

The owner said yes to every name and card text on 29 December 2026. The picture's "Cinderkeep Keep" became **Cinderkeep Hold**, because it said "keep" twice.

In the code the theme's id is **`kingdom`**, whatever it is called: saved games and the statistics keep the id, so it can't
change later, and the name can.

The place names were searched for on the same day. None was found as a place in another board game. Stormhaven is also a region in
The Elder Scrolls Online; we have no "Stormhaven" alone, only Stormhaven Keep. A search is no lawyer: look once more before launch.

## 3. The board

`#` is the tile's place, counting from Start. The prices are ours, so seven differ from the picture: 3, 8, 13, 18, 23, 27 and 32.

| Set | Tiles |
| --- | --- |
| Brown | 1 Goldmead Village · 3 Blackfirth Village |
| Light blue | 6 Lakesend Village · 8 Cloudspire Citadel · 9 Highcliff Keep |
| Pink | 11 Rosehaven Village · 13 Petalford Mill · 14 Briarwick Keep |
| Orange | 16 Stonebrook Village · 18 Cinderkeep Hold · 19 Starfall Citadel |
| Red | 21 Rivermoor Keep · 23 Redspire Citadel · 24 Suncrest Keep |
| Yellow | 26 Valebridge Mill · 27 Aurelmere Citadel · 29 Highfield Keep |
| Green | 31 Lionreach Village · 32 Greenford Keep · 34 Oakheart Village |
| Dark blue | 37 Eldercrest Citadel · 39 Stormhaven Keep |

| # | Model city | Crownmere | Picture |
| --- | --- | --- | --- |
| 0 | Start | Crown Gate | crown and arrow |
| 10 | Jail | The Dungeon | gate with torches |
| 20 | Holiday | Wayfarer's Rest | helmet |
| 30 | Go to Jail | Seized by the Jailer | crossed swords |
| 5, 15, 25, 35 | the 4 stations | Mistshore Port, Moonwell Port, Deepwater Port, Rivermarch Port | their own |
| 12, 28 | Power Company, Water Works | Ironvale Mine, Sunvale Mine | their own |
| 4 | Income Tax | The King's Tallage | scroll |
| 38 | Luxury Tax | Crown Tithe | scroll |
| 2, 17, 33 | Treasure | Royal Coffer | chest |
| 7, 22, 36 | Surprise | Raven's Tidings | raven |

**Different from the picture:** 4 and 38 are taxes (a mine and a raven there), 27 and 28 are swapped, 7 and 36 have the raven and 17 the chest
(scrolls there). Emberholt Mine is not used.

| Word | Crownmere |
| --- | --- |
| house, hotel | cottage, stronghold |
| jail | the Dungeon |
| jail card | royal pardon |
| jail fine | ransom ("Pay £50 ransom") |
| a paid tax | "paid £200 for the King's Tallage", "paid £100 for the Crown Tithe" |
| on holiday | on leave |

"Station", "utility" and "Just visiting" are the same in every theme.

## 4. The cards

Each card does what the card in the same place does on every board (`shared/src/cards.ts`). Easy English, a little funny, no "thou" or "ye".

| Raven's Tidings (was Surprise) | Effect |
| --- | --- |
| The heralds call you home. Advance to Crown Gate. | to Start |
| A fair wind at last. Advance to Mistshore Port. | to tile 5 |
| The night ship is leaving. Advance to Moonwell Port. | to tile 15 |
| There's a feast on the moor. Advance to Rivermoor Keep. | to tile 21 |
| The hunt is on! Advance to Briarwick Keep. | to tile 14 |
| The king calls his council. Advance to Stormhaven Keep. | to tile 39 |
| The miners found something shiny. Advance to Sunvale Mine. | to tile 28 |
| Your map was upside down. Go back 3 tiles. | back 3 |
| You insulted the royal cook. Go straight to the Dungeon. | to jail |
| Royal pardon. Keep it to walk out of the Dungeon. | jail card |
| Your ballad is sung in every tavern. Collect £50. | +£50 |
| You win the archery contest. Collect £150. | +£150 |
| Your horse ate the bishop's roses. Pay £15. | −£15 |
| You sat on the bard's lute. Pay £20. | −£20 |
| You're the new lord mayor. Pay each player £50. | pay each £50 |
| The royal builder inspects your walls. Pay £25 per cottage and £100 per stronghold. | repairs |

| Royal Coffer (was Treasure) | Effect |
| --- | --- |
| A new year begins in the kingdom. Advance to Crown Gate. | to Start |
| You find a chest under the old oak. Collect £200. | +£200 |
| Your pig wins first prize at the fair. Collect £100. | +£100 |
| A distant baron remembers you in his will. Collect £100. | +£100 |
| You sell a slightly dented suit of armour. Collect £50. | +£50 |
| You paint the queen's portrait, and she likes it. Collect £25. | +£25 |
| The tax collector counted twice. Collect £20. | +£20 |
| You come second in the egg race. Collect £10. | +£10 |
| You are knighted today! Collect £10 from every player. | from each £10 |
| The healer used too many leeches. Pay £50. | −£50 |
| You fell off your horse at the tournament. Pay £100. | −£100 |
| Sword lessons, and a new hat for the teacher. Pay £50. | −£50 |
| You lost a bet with the jester. Pay each player £20. | pay each £20 |
| A dragon sat on your roofs. Pay £40 per cottage and £115 per stronghold. | repairs |
| You fished in the king's pond. Go straight to the Dungeon. | to jail |
| Royal pardon. Keep it to walk out of the Dungeon. | jail card |

## 5. The pieces

| Colour | Piece | Its code name | Picture |
| --- | --- | --- | --- |
| Red | Dragon | dog | **the owner makes it** |
| Blue | Knight | cat | ✓ |
| Green | Warhorse | car | **the owner makes it** |
| Orange | Lion, sitting | ship | **the owner makes it** |
| Purple | Queen | plane | ✓ |
| Pink | Castle tower | rocket | **the owner makes it** |
| Teal | Wizard | vaultor | ✓ |
| Black | Ranger with a raven | vesper | ✓ |

![Knight, queen, wizard and ranger, repainted in a first test](crownmere/pieces.webp)

![The eight pieces in the game now, and their coins](crownmere/pieces-built.webp)

**Built for now (16.7, first part):** the owner wanted no toy left in this theme (29 December 2026), so the four miniatures there are play all eight pieces.
The knight, queen, wizard and ranger have their own colours; until the other four are drawn, the **red knight** stands in for the dragon, the **green ranger** for
the warhorse, the **orange queen** for the lion and the **pink wizard** for the castle tower. To put a new one in: save its picture as `dragon`, `warhorse`, `lion`
or `tower` (.jpg or .png) with the originals (section 9), run `pieces.py`, and give it its name in `PIECE_NAMES` (`kingdom/look.tsx`). When all eight are there,
the knight, queen, wizard and ranger lose the colour in their names.

- **The navy enamel is repainted** in the player's colour; bronze and steel stay as they are. The first test (above) is too dark at board size:
  it is painted brighter, with the glow every theme has, and the figures are 1.28 times as big on the board, as they are narrow.
- **Their coin** is gold with a band of the player's colour, and shows the head and shoulders.
- **They keep their base.** "No disc under a piece" still holds in the other themes.
- **They hop:** lift, lean, land. The strip of 8 frames is made from the one picture, as Last Encore's are (`lastEncore/pieceArt.ts`).
- **Shapes matter most.** At board size the wizard, queen and ranger look alike, so the four new pieces aren't people in cloaks.

### Prompts for the four missing pieces

Attach the knight's picture as the style example. Square, 2048 × 2048. Use the shared text, with one piece's text in the place of `[PIECE]`:

> A tabletop game miniature of [PIECE], in exactly the same style, base, lighting and camera angle as the attached knight figurine. Strong, clear
> silhouette that can be recognised when very small. It stands on a round antique bronze base with a stepped edge, a glossy navy blue enamel top and a
> ring of bronze Celtic knotwork. Full figure and whole base visible, centred, nothing cut off, no wider than the base. Plain warm light grey studio
> background, soft light from the upper right, soft shadow to the left. Realistic product photo, sharp focus. Only bronze, silver steel and navy blue.
> No other colours, no text, no logo, no other objects.

| Piece | `[PIECE]` |
| --- | --- |
| Dragon | a dragon sitting upright on its back legs, head raised and turned slightly to the viewer's left, wings half folded and held high, tail curled around its feet. Aged bronze scales with worn golden highlights; wing membranes and chest plates in glossy deep navy blue enamel. No fire |
| Warhorse | a medieval warhorse without a rider, three-quarter view facing the viewer's left, one front leg raised, neck arched. Silver steel armour with bronze trim, an empty saddle, and a long cloth in glossy deep navy blue enamel with a bronze knotwork border and a small bronze crown |
| Lion | a royal lion sitting upright, facing slightly to the viewer's left, with a very large thick mane, one front paw on a small shield. Aged bronze body; a short cape and the face of the shield in glossy deep navy blue enamel, with a bronze crown on the shield. No crown on its head |
| Castle tower | a single tall, thick, square castle tower with wide battlements, an arched gate with a portcullis and small round turrets. Silver steel walls with bronze edges; a long banner above the gate and the turret roofs in glossy deep navy blue enamel, with a bronze crown on the banner. No people |

**A picture is good when** the whole base shows, about as big as the knight's; navy is the only blue, and there is plenty of it; and it is still
recognisable at the size of a thumbnail.

## 6. The jailer

He makes the police van's trip (`client/src/game/policeVan.ts`): the same way round the board, for the tile and for a card, and pieces step aside.

1. He leaves the Dungeon with slow, heavy hops.
2. At the player, the shackles close with a clank.
3. He goes back with the player's piece hopping behind him on a chain.
4. The Dungeon's gate slams.

- **Sound:** heavy steps, chains and a low bell. No siren, no engine.
- **Message:** "⛓️ The jailer is coming…" in place of "🚨 Police on the way…".
- He stays red and stands a little bigger than the pieces, with no player's glow. His one picture is turned over when he goes right.
- Who comes belongs to the look on the screen, so a phone, which draws Model city, still shows the van and its message.

**Built (16.8):** `client/src/game/jailer.ts` plans him, `client/src/board/Jailer.tsx` draws him. He hops two tiles at a time, 1/8 second a tile, and lands on every
corner. Everyone in a room must see the trip end at the same moment, so a phone's van drives as slowly in this theme. A torch's light round him makes him stand
out from the dark tiles. On a side of the board he and the piece stand side by side, or he would hide it.

## 7. The dice

Ivory-coloured bone with dark brown pips and slightly worn edges, to stand out on the navy sea. Thrown lower than Model city's, with less spin and fewer bounces.

Built (16.6): every face wears one picture of 2 KB (`art/bone.webp`), and the pips are drawn over it.

## 8. What is new work

Most of a theme is values and pictures. These parts weren't ready for it:

| What | Where | Step |
| --- | --- | --- |
| ~~The money sign~~ | Built: `money` in the theme's words (`shared/src/themes/words.ts`), written by `formatMoney(amount, game)` | 16.2 ✓ |
| ~~Who fetches a player~~ | Built: `fetches` in the look (`client/src/themes/look.ts`) | 16.8 ✓ |

The setup page, the rooms' pages and the admin page's lists and sums aren't inside one game: they keep `$` (`plainMoney`).
The loading page is in the look of the last game, so its tips and its small game use that theme's sign and words (16.5). One game opened on the admin page has its own sign.

## 9. The pictures

The originals are the owner's, outside this repository, in `~/monopoly-game-art/crownvale/new-2026-12-29/`: the board, wizard, knight, queen, ranger and jailer,
2048 × 2048 (the jailer 1024 × 1024). The scripts that cut and repaint them stay there too, as for the van and Vesper:
`python3 cut-board.py <folder>` makes the paintings, the map without its old name and card decks, and the crown; `bash logo.sh <folder> <Chrome>` puts the
new name in the crown's logo. `python3 cut-pieces.py <folder>` cuts out and repaints the figures for the waiting room's pictures, and `python3 pieces.py <the theme's art folder>` makes the pieces' coins and the strips they hop in. `python3 bone.py <folder>` draws the dice's bone. `python3 jailer.py <his cut picture> <folder>` makes the jailer's picture. `npx tsx room.mts <pieces> <folder> <site>`, run in this repository
with the game served at `<site>`, photographs the real board in 3D with four figures on its map: the waiting room's pictures (`art/room/`). Run it again when the board or the pieces change. The results are in `client/src/themes/kingdom/art/`; which tile has which painting is in `places.ts` there.

- **The paintings are small:** about 150 × 120 pixels each. That is enough for a tile, but soft on a property card, which is 436 wide. On the board's two sides
  the names were painted over them; the script paints the sky back.
- **Built with them (16.4), and they look good.** A larger board **without any words or prices** would still make the property cards sharper: put it in the
  script's place and run it again.
- The pictures from the older drawing (`pictures/` there) are not a way round it: they are simplified shapes, and some places look different.
- **Weight:** `npm run check:size` must stay within its budgets. Pictures are WebP files of their own, never inside the script, or a phone that never shows them downloads them.

## 10. Steps

One pull request for each, every one on top of the one before; the owner merges them in order. What each builds is in [ROADMAP.md](../ROADMAP.md), Phase 16.

| Step | Size | Waits for |
| --- | --- | --- |
| 16.1 This guide | S | – |
| 16.2 The money sign | S | – |
| 16.3 The words | S | 16.2 |
| 16.4 The board and its cards | M | 16.3 |
| 16.5 The windows and pages | M | 16.4 |
| 16.6 The dice | S | 16.4 |
| 16.7 The pieces: first part built, with four stand-ins | M | 16.4, and the owner's four pictures |
| 16.8 The jailer | M | 16.4 |
| 16.9 Playtest | S | all of them |

16.8 doesn't need 16.7: if the four pictures take longer, the jailer comes first. The last of 16.5 to 16.8 takes the theme out of `UNFINISHED`.

# The Model city look: the plan

*Design approved by the owner on 16 December 2026. The first part is built: Model
city can be chosen as a theme (section 2).*

This is Phase 11. **Model city** is a look: a dark plum page and panels (orange and cream until 18 December 2026), 3D
characters, and a city of little 3D houses. It **never changes the rules**. Board
tiles keep their look; only the pieces, houses and hotels standing on them change.

**It is a theme, not a replacement** (the owner, 16 December 2026). The look the
game had before stayed as the theme **General**, the default, until **22 December
2026, when the owner had General removed**: Model city is now the only theme and
the default, and new themes come later. What this page says about General is
history.

**Design:** <https://claude.ai/artifact/QUWvhDTTmFSadpP7URuZ1N> (private to the
owner until shared). The parts marked "1 Model city" are the approved ones. Each
step below names the parts it builds. When this page and the design disagree
about the look, the design is right.

## 1. Decided

- **The property card** is 260 by 458 px on every screen and never grows. The
  same card opens when a player lands on a property and when anyone clicks one.
  Its buttons stand beside it, not under it.
- **Buttons on the card:** Buy and Auction on landing. For the owner: Build,
  Sell and Mortgage, when they click it. It doesn't open by itself after buying (the
  owner, 20 December 2026).
- **Everyone sees the card** while one player decides, but only that player has
  the buttons.
- **Messages** (Surprise, Treasure, tax) have no OK button. They stay open for
  5 seconds, the same for every player.
- **"You pay $22"**, the card shown after landing on someone's property, stays open
  for 3 seconds, also the same for everyone.
- **Whose turn it is:** the player's coin flips and the character jumps out. On
  the board that piece is a little bigger, with a glow in the player's colour.
- **The harbour look** (the owner, 19 December 2026) replaces the board, the cards and the
  colours of a game: a wood and gold frame, cream tiles with one icon each (a landmark for
  every place, the same train for every station), a line in the owner's colour on the
  tile (no character), white houses and hotels, a light and
  quiet middle, and gold-framed cards with "Each house or hotel" and the tile's icon, also lit
  large over the bay at dusk, the same on every card. The pages before a game
  keep the night city. Where this page says otherwise (the tiles keep their look, the
  260 by 458 card, the plum colours), this line wins.
- **Buttons and dice** (the owner, 19 December 2026): the main button is glossy green and the
  other choices cream, both in a gold rim, with a gold star on each side of the big one; the
  dice are cream with a gold edge and green dots, lying a little askew.
- **Pieces on the board** (the owner, 19 December 2026): no disc under them. Each is a
  strip of 8 frames that plays while the piece moves, with a shadow that stands it on
  the board.
- **The dog has legs** (the owner, 20 December 2026): it sits, stands up before it moves, walks
  up to 4 tiles and runs further than that, then sits down. While it waits it scratches its ear, tilts
  its head or yawns, at random, every 2.5 to 7 seconds. It is seen
  from behind up the left side and from the front down the right side, and rounds the corners
  in a curve. All of it is in `client/src/dog/` (README there), with a page to watch it:
  `dog.html` while `npm run dev` runs.
- **So has the cat** (the owner, 20 December 2026): it moves just as the dog does, and while it
  waits it licks its paw, tilts its head or yawns. Its pictures are in `client/src/cat/`, and its
  page is `cat.html`.
- **Vaultor** (the owner, 23 December 2026) takes the crown's place, on the teal colour: a big, slow
  vault robot in navy and gold. He stands a third taller than the other pieces, never runs, and walks
  a step a tile (360 ms; 450 ms up and down the sides) with a giant's stomp, each footfall shaking him
  and sounding low. He is drawn facing the four ways and turns slowly, a quarter at a time (960 ms).
  Standing still he faces us: he turns to his way before he sets off, rounds corners slowly as he goes,
  and once there turns, on a corner first to face his next way, then on round to face us. While he
  waits he looks around, waves, flips a coin or bows, every 5 to 10 seconds. He never jumps or
  bounces: not when his turn comes, not out of his coin,
  not onto his stand. His coin is the teal coin, with him in it. All of it is in
  `client/src/vaultor/` (README there); his page is `vaultor.html`.
- **Vesper** (the owner, 23 December 2026) takes the fox's place, on the black colour: a fox mage in
  a green and gold robe with a floating lantern, tall and stately. She stands 1.15 times as tall as the
  other pieces and walks unhurried, a step a tile (320 ms; 400 ms up and down the sides). She is drawn
  facing the four ways like Vaultor and uses the same code (`client/src/fourWays/`), but rounds corners
  in stride, turning as she walks, as her pack shows. She sounds like a spy: a bad feeling as she sets
  off, then a creeping plucked tune, a note a tile. While she waits she breathes, all the time, and every
  4 to 8 seconds flips her hourglass, tilts her head, bows, hovers or dances a two-step, at random. Her coin is the black coin, with her in it. All of it is in `client/src/vesper/` (README
  there); her page is `vesper.html`.
- **The lobby** (every page before an online game) has the Model city look for
  everyone. The theme the host picks changes only the game.
- **The chat** is always open, to the left of the board.
- **Declare bankruptcy** stands where Leave game was. Leave game shows only after
  bankruptcy. Anyone else leaves by closing the page or pressing Back, and the
  turn clock deals with it as it does today.
- **Not in this phase:** points, building levels and the page "How points work".
  They need a database and come after launch. Leave out the links to that page,
  and the points and building levels in the waiting room and the results.

## 2. The order

**Built so far**, only while the Model city theme is on unless it says otherwise:

- The theme setting and the picker, in the waiting room and on the setup page
  (docs/THEMES.md, section 7).
- 11.1: the pictures and fonts, and the colours and buttons in
  `client/src/themes/city/`. The lobby pictures are in
  `client/src/assets/lobby/`.
- 11.2: all of it.
- 11.3: all of it. Three things differ from the design: the colours are the night look's,
  the board keeps as much of the window's height as fits (the design stops at 800 px), and
  Send in the chat is an arrow, as in the waiting room. Where Declare bankruptcy and Leave
  game stand, and what they do, is the same in every theme.
  **The right panel was redrawn on 20 December 2026** from the owner's picture: one gold
  frame, a line for each player (portrait, name, money, Your turn or Trade), a box for
  each set with its colour down the left edge, and the trades in a drawer at the foot
  (`.side__frame` in `themes/game.css`). The figure no longer jumps out of its coin there.
  The chat on the left has the same frame, with a box and a portrait for each message.
- 11.4: all of it. The property card, alone in the middle of the board, for buying, for
  clicking a tile and for an auction. Since 20 December 2026 (the owner's pictures) its
  buttons stand on green at its foot, inside the gold frame: Buy and Auction; build, sell
  and mortgage as icons, which say the price, or why not, when pointed at; or the three
  bids. At the top are the owner (or who bids the most) and Close (or the time left).
  While one player decides, the others see the same card with "Ann is deciding" and
  nothing to press. After buying it closes, and opens again only with a click. Who holds the rest
  of the set isn't on the card: the owner's picture has no place for it.
- 11.5: all of it but the card for rent (section 5). Cards open and close at the same time
  for everyone, in every theme, and have no button. Picture cards for Surprise, Treasure and
  both taxes; Luxury Tax opens its card for 5 seconds, then it is paid. Income Tax has a wider
  card of its own (the owner's picture, 20 December 2026): the harbour at night in gold with
  a glowing bill, "Which costs less?", and its two ways to pay at its foot. It never says
  how the percentage is worked out, or what it comes to. Clicking the tile shows the same
  card without the buttons.
- 11.6: all of it. The trade builder and the window that answers an offer (the owner's picture, 20
  December 2026; `dialogs/TradeWindow.tsx`). They lie over the whole board, because two columns
  need more room than its middle. Always "You give" and "You receive", with a line for each
  place. Added to the picture: the price on each line, the cash each player has after
  the trade, a star for a place that completes a colour set, and small portraits to pick
  someone else to trade with. And our own question window in place of the browser's
  (`dialogs/QuestionDialog.tsx`), in every theme: before bankruptcy, a new game, and leaving
  a game that is still going. The safe answer is the green one.
- From 11.7: home, the waiting room and the invite page, **for everyone**, whichever
  theme the host picks. Still to do: message pages and the one-screen setup page.
- **Night look, 18 December 2026** (the owner asked for it; it replaces the design's
  colours and its home page). Home is one screen with no scrolling: one dialog with Play
  and the public rooms, over the toy city at night with chips and dice
  (replaced by 11.11 and 11.12, below).
  The waiting room is dark and leans a little towards the picked theme's colours. Model
  city is a dark plum theme with red main buttons, in place of warm orange; General keeps
  its look with softer greys. Colours fade from one theme to the next, pages fade in, and
  a thin shade takes the glare off the white tiles (`themes/smooth.css`). Property cards
  don't change.
- **The first page, 28 December 2026** (11.11, the owner's picture; it replaces the home page of
  the night look): two heroes on the board under a full moon, the name in gold, a name box and one
  large Quick Play. Everything else opens in the same place, one part at a time
  (`screens/HomeScreen.tsx`, `HomeScene.tsx`, `home.css`). Deep blue, gold and red, whichever theme a
  game has. The **invite page** has the same look since 11.12: the same scene and plates
  (`HomeFrame.tsx`), with the room's code, a name box, Join Room and Just watch.
- From 8.7: the dice, cream toy blocks with a throw of their own (lower,
  slower and bouncier than General's).

The design's layout and its new behaviour (what is in 11.4 to 11.8 and not in this
list) are still to do.

The game isn't live yet, so `main` may show old and new pages side by side for a
while.

| Step | Issue | What | Size | Starts after |
| --- | --- | --- | --- | --- |
| 11.1 | #119 | Pictures, fonts and colours | S | pull requests #108 and #118 are merged |
| 11.2 | #120 | Pieces and buildings on the board | M | 11.1 |
| 11.3 | #121 | The game screen | M | 11.2 |
| 11.4 | #122 | The property card, buying and auctions | M | 11.3 |
| 11.5 | #123 | Cards that open and close together | M | 11.4 |
| 11.6 | #124 | Trades, offers and questions | S | 11.4 |
| 11.7 | #125 | Lobby pages | M | 11.2 |
| 11.8 | #126 | Results | S | 11.2 |
| 11.9 | #127 | Clean up and playtest | S | all of the above |

**What waits for this phase**

- **8.4 Phones** was done first after all (22 December 2026, the owner's request
  and pictures): a phone always shows Model city, in a layout of its own
  (`themes/city/phone.css`, ROADMAP 8.4). The steps left here must keep it
  working: `npm run check:browser -- --phone`.
- **8.5 Accessibility** checks the finished pages, so it comes after it too.
  (8.6 Speed moved into 13.7, docs/MOBILE.md.)
- **10.3 Themes on the screen** also follows 11.9, through 8.4. It gets smaller,
  because the new styles use CSS variables from the start (11.1).
- **10.1, 10.2 and 10.5** don't touch these files and can go on now.

## 3. The steps

### 11.1 Pictures, fonts and colours

Nothing changes in General.

- Copy the pictures into `client/src/themes/city/art/`: 8 characters (standing, head,
  board piece), 8 coins, the house and the hotel, 28 property scenes, the card and
  tax scenes, and the lobby pictures.
  The characters, buildings and scenes come from the owner's art folder.
- Put the fonts (Red Hat Display and Red Hat Text, open licence) in the project,
  with their licence. The page must not load them from Google.
- `client/src/themes/city/city.css`: the colours, round corners, shadows and button styles as
  CSS variables, only under `:root[data-theme="city"]`. `styles.css` holds General
  and everything the two looks share. (Since 10.3 it holds only the fonts and the colours: what is drawn with them,
  for every theme, is `client/src/themes/game.css`.)
- A test that every piece, ownable tile and tax tile has its picture.

### 11.2 Pieces and buildings on the board

*Design: The characters · Sharing a tile · The property card, house and hotel*

- `PlayerToken` becomes the 3D coin next to names, and the standing figure on the
  board. The piece still follows the player's colour, so the saved game doesn't
  change.
- A new file `client/src/board/standing.ts` holds the rules for where one to six
  pieces stand on each kind of tile. They are already worked out in the script of
  the design's "Sharing a tile" page. Prisoners stay behind the bars, visitors
  outside.
- `BuildingIcons.tsx` draws the new house and hotel in the colour strip, side by
  side along the top and bottom and one above the other on the sides. Four houses
  must fit.
- The drop-in animation from 8.2 still works.

### 11.3 The game screen

*Design: the six "game" pages*

- Chat column, players, waiting offer, and Your properties in their new panels.
- The middle of the board: whose turn, dice, the big button and the line saying
  what to do. Jail choices and owing money too.
- The coin flip when the turn passes; with reduced motion the figure just appears.
- Declare bankruptcy, and Leave game only after it.
- Lost connection, removed from the game, and watching.

### 11.4 The property card, buying and auctions

*Design: windows "buying a property", "auction" and "a property's card" · all the cards*

- `TileCard` becomes the new card, for streets, stations and utilities. The rent
  that applies now is the dark row.
- Windows fill the middle of the board and don't dim the rest of the page.
- Buying: the card with Buy and Auction beside it, and who holds the rest of the
  set. After buying, the card closes; a click on the tile opens it with Build, Sell and
  Mortgage (the owner, 20 December 2026).
- The other players see the same card without buttons while one decides.
- Auction: the new bid buttons and the countdown.

### 11.5 Cards that open and close together

*Design: windows "a drawn card", "tax" and "a property's card" (landed on Ines's property)*

Three things make the same card open or close at different times today. All are
fixed here:

| Today | Change |
| --- | --- |
| Each browser rolls the dice for its own random time, 1 to 3 seconds (`diceTumble.ts`) | The time comes from the game's own random state after the move, which is the same in every browser |
| A drawn card closes when its player presses OK, or after 6 seconds | No OK; 5 seconds for everyone |
| With reduced motion the dice, the moves and the police van take no time at all | They take the same time as for everyone else, without moving |

- Surprise, Treasure and both taxes get picture cards. The Income Tax choice shows
  its two ways to pay, but not how the percentage is worked out (the owner, 20 December
  2026; this replaces the design, which explained it). *Built.*
- Landing on someone's property shows its card with "You pay $22". It closes by
  itself after 3 seconds, at the same time for everyone. *Not built: see section 5.*
- A test plays the same online move in two playbacks, one with reduced motion, and
  compares when each card opens and closes.
- The turn clock counts this time as the player's own. Check that 90 seconds is
  still enough after a roll, a move and a card. *It is: the longest move of 2,000 tried
  takes 16.5 seconds, and a vote to kick opens after 30.*

### 11.6 Trades, offers and questions

*Design: windows "making a trade", "answering an offer" and "bankruptcy and leaving"*

- The trade builder and the offer window in the new look.
- Our own windows in place of the browser's question boxes (`window.confirm`), for
  going bankrupt, leaving, and starting a new game.

### 11.7 Lobby pages

*Design: Model city (home) · waiting room · watching · a player lost connection ·
you lost connection · invite page · message page · play on one screen. For home, the
waiting room and the invite page, the row "New lobby, 16 December" replaces these.*

- Every page under `client/src/screens/` except the game and the results.
- What the buttons do stays as Phase 7 built it. The new lobby design has some new
  words ("New room", "I have a code", "Friends" and "Anyone").

### 11.10 The waiting room shows the theme's board

*Added 23 December 2026. Design: the owner's pictures of that day, drawn again as
`room3-computer.png` and `room3-phone.png` in `~/monopoly-game-art/lobby/room-design-2026-12-23/`
(the HTML they were drawn from is in `mock/`).*

- The middle of the waiting room is the picked theme's **real board in 3D**: a photo of the
  game's own board laid on a wooden board in Blender, with the theme's place built in its
  middle (for Model city the harbour: town, clock tower, palms, pier, lighthouse, boats).
  `harbour/board3d.py` makes it from `harbour/board3x.png`; a new theme makes its own.
- This reverses "the lobby looks the same in every theme" for the **waiting room only**: the
  owner wants the players to see the board they are about to play on. Home and invite stay
  the same for everyone.
- Theme card: the picked theme's picture with its name on it, a round button per theme, and
  locked "Soon" buttons for themes not built yet (three places in all).
- House rules with short names and an icon each ("Auctions", "Holiday pot"); the full
  wording is the row's tooltip.
- Each player stands on their coloured stand under the board, with "You", "Host" (a crown),
  "Joined" or "Connection lost". An open seat is a gold ring with Invite (copies the link).
  "Ready" and "Add bot" in the pictures wait for features that don't exist yet (Phase 12
  adds bots to rooms).
- The characters come alive (the owner asked for this while it was being built): a piece
  plays one of its own motions soon after it is picked, then again at random times (the dog
  and the cat groom, tilt their heads or yawn; the other pieces play their 8 frames). None
  move with reduced motion. They stand on their own empty stands (`assets/lobby/stand-*.webp`,
  rendered from the lobby figures' scenes with the figure left out).
- The bar at the foot: Your piece (the eight coins, taken ones grey with the owner's name)
  and Start game, or who the others wait for.
- On a phone: one screen, never scrolling. The board and the players at the top, then rows
  for Theme, Your piece, House rules and Chat; rules, theme and chat open as sheets.
- A computer narrower than 1260 px has no chat column: a Chat button in the top bar (with
  how many messages are new) opens it as a sheet. Under 860 px high the theme card and the
  rules draw smaller, so every rule shows without scrolling.

### 11.8 Results

*Design: results, you won · you came last · turn limit*

- The winner, the places, the money table, the win chance graph and the log.

### 11.9 Clean up and playtest

- Remove styles no theme uses any more. General's pieces, houses and styles stay.
- Compare every page with the design, side by side.
- Play a whole game on one screen and one online with four players.
- Measure how much the page loads, and note it in 13.7 (docs/MOBILE.md). Scenes load when a card
  needs them, not all at the start.

## 4. For every step

- Only `client/` changes. If a step seems to need a change in `shared/` or
  `server/`, stop and ask: the look must not change the rules.
- The browser check finds buttons by their class names (`PLAY_STEP` and
  `PAGE_STATE` in `scripts/check-browser.ts`). Keep those names or change the
  check in the same pull request. From 11.5, cards have no button to press, so it
  has to wait for them.
- Keep today's labels for screen readers, and keyboard use.
- **General must look as it did.** Check both themes in the browser;
  `npm run check:pr` plays a game in each.
- Put screenshots of the built page in the pull request.

## 5. To decide

- **The card for paying rent.** On 16 December 2026 the owner wanted it open for 3 seconds;
  on 20 December they said a property's card opens only when a player clicks it. Left out
  until they say which.
- **New behaviour, in which themes?** No OK button and the same times for everyone
  (11.5), and our own question windows (11.6), are built in every theme, as proposed: they
  are about how the game plays, not how it looks.
- **Pictures for the Surprise and Treasure cards.** Only 3 of the 32 have their own
  scene. Proposed: the others use one picture for each deck at first, and their own
  scenes can be drawn later without changing code.

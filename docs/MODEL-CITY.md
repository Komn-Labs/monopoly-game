# The Model city look: the plan

*Design approved by the owner on 16 December 2026. None of it is in the code yet.*

This is Phase 11. The whole page gets a new look called **Model city**: a warm
orange page, cream panels, 3D characters, and a city of little 3D houses. It
**never changes the rules**. Board tiles keep today's look; only the pieces,
houses and hotels standing on them change.

**Design:** <https://claude.ai/artifact/QUWvhDTTmFSadpP7URuZ1N> (private to the
owner until shared). The parts marked "1 Model city" are the approved ones. Each
step below names the parts it builds. When this page and the design disagree
about the look, the design is right.

## 1. Decided

- **The property card** is 260 by 458 px on every screen and never grows. The
  same card opens when a player lands on a property and when anyone clicks one.
  Its buttons stand beside it, not under it.
- **Buttons on the card:** Buy and Auction on landing. For the owner: Build,
  Sell and Mortgage, also straight after buying.
- **Everyone sees the card** while one player decides, but only that player has
  the buttons.
- **Messages** (Surprise, Treasure, tax) have no OK button. They stay open for
  5 seconds, the same for every player.
- **"You pay $22"**, the card shown after landing on someone's property, stays open
  for 3 seconds, also the same for everyone.
- **Whose turn it is:** the player's coin flips and the character jumps out. On
  the board that piece is a little bigger, on a white ring.
- **The chat** is always open, to the left of the board.
- **Declare bankruptcy** stands where Leave game was. Leave game shows only after
  bankruptcy. Anyone else leaves by closing the page or pressing Back, and the
  turn clock deals with it as it does today.
- **Not in this phase:** points, building levels and the page "How points work".
  They need a database and come after launch. Leave out the links to that page,
  and the points and building levels in the waiting room and the results.

## 2. The order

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

- **8.4 Phones** changes the same pages and the same `styles.css`. Done first, it
  would have to be done again. It starts after 11.9. The design has no phone
  pages yet, so 8.4 needs those drawn first.
- **8.5 Accessibility** and **8.6 Speed** check the finished pages, so they come
  after it too.
- **10.3 Themes on the screen** also follows 11.9, through 8.4. It gets smaller,
  because the new styles use CSS variables from the start (11.1).
- **10.1, 10.2 and 10.5** don't touch these files and can go on now.

**General** (docs/THEMES.md) will then mean the Model city look.

## 3. The steps

### 11.1 Pictures, fonts and colours

Nothing on the page changes yet.

- Copy the pictures into `client/src/assets/city/`: 8 characters (standing, head,
  board piece), 8 coins, the house and the hotel, 28 property scenes, the card and
  tax scenes, and the lobby pictures.
  The characters and buildings come from the owner's art folder. **Some of the
  scenes exist only on the design canvas today, so save them first.**
- Put the fonts (Red Hat Display and Red Hat Text, open licence) in the project,
  with their licence. The page must not load them from Google.
- `client/src/city.css`: the colours, round corners, shadows and button styles as
  CSS variables, under their own class names. `styles.css` stays for pages not
  rebuilt yet.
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
  set. After buying, the same card stays with Build, Sell and Mortgage until the
  player closes it.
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
  its two amounts, and how the percentage is worked out.
- Landing on someone's property shows its card with "You pay $22". It closes by
  itself after 3 seconds, at the same time for everyone.
- A test plays the same online move in two playbacks, one with reduced motion, and
  compares when each card opens and closes.
- The turn clock counts this time as the player's own. Check that 90 seconds is
  still enough after a roll, a move and a card.

### 11.6 Trades, offers and questions

*Design: windows "making a trade", "answering an offer" and "bankruptcy and leaving"*

- The trade builder and the offer window in the new look.
- Our own windows in place of the browser's question boxes (`window.confirm`), for
  going bankrupt, leaving, and starting a new game.

### 11.7 Lobby pages

*Design: Model city (home) · waiting room · watching · a player lost connection ·
you lost connection · invite page · message page · play on one screen*

- Every page under `client/src/screens/` except the game and the results.
- Buttons, words and behaviour stay as Phase 7 built them.

### 11.8 Results

*Design: results, you won · you came last · turn limit*

- The winner, the places, the money table, the win chance graph and the log.

### 11.9 Clean up and playtest

- Remove the old styles and the old piece and house pictures. Update the icon
  licence file if an icon is no longer used.
- Compare every page with the design, side by side.
- Play a whole game on one screen and one online with four players.
- Measure how much the page loads, and note it in 8.6. Scenes load when a card
  needs them, not all at the start.

## 4. For every step

- Only `client/` changes. If a step seems to need a change in `shared/` or
  `server/`, stop and ask: the look must not change the rules.
- The browser check finds buttons by their class names (`PLAY_STEP` and
  `PAGE_STATE` in `scripts/check-browser.ts`). Keep those names or change the
  check in the same pull request. From 11.5, cards have no button to press, so it
  has to wait for them.
- Keep today's labels for screen readers, and keyboard use.
- Put screenshots of the built page in the pull request.

## 5. To decide

- **Pictures for the Surprise and Treasure cards.** Only 3 of the 32 have their own
  scene. Proposed: the others use one picture for each deck at first, and their own
  scenes can be drawn later without changing code.

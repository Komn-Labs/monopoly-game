# Roadmap

How we get from today's board demo to a finished online multiplayer game.

## How to use this roadmap

- Work through the phases in order, and through the steps in each phase in order.
- Every step has two parts:
  - **Build:** what we write.
  - **Achieve:** what must be true when the step is finished. This is how we check it.
- A step is finished when its **Achieve** is true, `npm test` and
  `npm run typecheck` pass, and its pull request is open. Then tick its box.
  Each step gets its own branch and PR; merge it before starting the next step.
- A phase is finished when every item in its **Phase done when** list is true.
- **Before starting a phase, add "How" notes to each of its steps** (files,
  engine functions to use, design decisions), as Phase 2 has. Later phases are
  only sketched until then, because they depend on decisions made along the way.
- If a step turns out bigger than expected, split it here first, then build it.
- New chat? Start with [CLAUDE.md](CLAUDE.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## The approach

1. **Local first.** Build the full game so it can be played in one browser by
   taking turns ("hot-seat"). That gives fast feedback on the interface and the
   rules, with no networking.
2. **Then online.** Every player's browser runs the same engine. The server
   passes the moves around in order and has no rules of its own; it follows the game with
   the same engine to run the turn clock and to refuse a move the engine refuses ([SPEC.md](SPEC.md), Part 2).
3. **Rules live in one place.** All game rules go in `shared/` as plain
   functions: `applyAction(state, playerId, action) → new state + events`. Local
   and online games both use it, and every rule has a unit test.

**Sizes:** S = an evening or two · M = about a week · L = more than a week

## Where we are now

*Updated 29 December 2026.* **118 of 132 steps done.**

- ✅ **Phase 0, Foundation**: done. The code is on GitHub (public repository
  `Komn-Labs/monopoly-game`, moved from `RanaweeraYHGR` on 22 December 2026), one pull request per phase so far; from
  Phase 2 on, one pull request per step.
- ✅ **Phase 1, Game engine**: done. All the rules for one turn work and are
  tested in `shared/`: dice, moving, doubles, buying, rent, tax, the Holiday
  pot, jail and cards. 176 tests pass, including a 500-turn random-game check.
- ✅ **3.4** (rent with houses, hotels and mortgages) was done early, as part of 1.6.
- ✅ **Phase 2, Local game screen**: done. The real engine runs
  in the browser; players are chosen on a setup screen; a side panel shows
  everyone's cash and properties; a Buy dialog shows the tile card; owned
  tiles are marked and any tile can be clicked for details; drawn cards pop
  up before their effect; jailed players get their choices; the action bar
  says what to do next; a game log tells every event. 187 engine and 100
  screen tests pass.
- ✅ **Phase 3, building and mortgages**: done, and signed off after the owner's playtest. **3.1** done: the engine builds houses and hotels (whole set,
  nothing mortgaged, evenly, paying the house cost), with tile actions
  (`{ type: "build", tileIndex }`) and `actionTiles`. **3.2** done: selling
  houses and hotels back for half the house cost, evenly. **3.3** done:
  mortgaging any owned tile without buildings in its set (50% of the price)
  and paying it off (55%). **3.5** done: a Manage properties dialog builds,
  sells, mortgages and unmortgages from the screen. **3.6** done: houses,
  hotels and mortgages are drawn on the board. After playtests, building,
  selling and mortgaging moved into the tile's details window (which
  highlights the rent charged now), a "Red's properties" panel took the game
  log's place, and the Manage dialog went. **3.7** (added after a playtest)
  done: landing exactly on Start pays $300 (passing it still $200), Holiday
  ends the turn and skips the player's next one (on doubles it only cancels
  the extra roll), Income Tax lets the player choose $200 or 10% of the money
  they received since their last turn, and the two taxes and the Jail corner
  have their own icons. **3.8** (also from the playtest) done: the Jail
  corner has a barred cell for prisoners with visitors outside it, the Go to
  Jail tile shows a drawn robber, landing on it sends a police van (drawn
  with depth, flashing lights and a siren) to fetch the player, and houses
  and hotels on the board are drawn as little buildings. 273 engine and 144 screen
  tests pass.
- 🧪 **Game checker** (added between 3.1 and 3.2): `npm run check:games`
  plays whole random games and checks every action and that every feature
  happens; a pre-commit hook and CI run it with the tests. Each step from now
  on also teaches it the step's new events (see CLAUDE.md).
- ✅ **Phase 4, auctions and trading**: done. **4.1** done: the engine
  runs auctions (declining a tile starts one when the `auctions` setting is
  on): any player still in the game can bid, the highest bidder pays and gets
  the tile when `closeAuction` arrives, and with no bids the bank keeps it.
  **4.2** done: the browser shows an auction window (the tile, who leads, a
  row of quick-bid buttons for every player, a countdown bar) and closes the
  auction 8 seconds after the last bid. **4.2b** (added after a playtest)
  done: declining a tile is now "🔨 Auction it" (a tile nobody buys always goes
  to auction), bids start at $2 and go up in $2, and the auction window
  shows only the player in front with the price, three bid buttons (+$2,
  +$10, +$100) and the tile's rent card. **4.3** done: the engine runs
  trades. The player whose turn it is offers another player tiles, cash and
  jail cards for tiles, cash and jail cards (before rolling or at the end of
  the turn); the game then waits for the answer: accept, decline, answer with
  an offer of their own, or (for the one who offered) cancel. Accepting moves
  everything at once. The log tells each step. **4.4** done: every other
  player's card has a "⇄ Trade" button that opens the trade builder: pick
  the partner, tick what you give and what you ask for (tiles, cash, jail
  cards) and send the offer; the engine's reason shows when it can't be
  sent. After trying 4.4 the owner decided that a waiting offer must not stop
  the game. **4.5** done: sent offers wait in a list while play goes on, can be
  answered or withdrawn on anyone's turn (not accepted during an auction), and
  one that stops being possible is cancelled by itself. **4.6** done: a sent
  offer pops up for the player it is made to, who can accept, decline, or
  change it and send it back, back and forth; a closed window is opened again
  from the list of waiting offers. 358 engine and 206 screen tests pass.
- ✅ **Phase 5, debt, bankruptcy and winning**: done, and signed off after the owner played a full game. **5.1** done: a
  player who can't pay in full pays what they have and owes the rest, shown
  below $0; they raise it on their own turn before playing on. **5.2** done: a
  player can declare bankruptcy and leave the game; their property goes to the
  player they owe, or back to the bank. **5.3** done: the last player left
  wins, and the game records each player's estimated win chance turn by turn.
  **5.4** done: a player who owes sees the turn buttons faded and their money
  flashes when they press one, and a won game has a full results page. After a
  playtest, leaving jail by fine, card or third roll now ends the turn.
  **5.5** done: `npm run check:full` plays 100 whole games to a winner with
  no errors. **5.6** (added after the full-game check found two stalemates in
  a later PR) done: a game lasts at most 200 turns for each player who started;
  then it ends and the richest player wins, so a game nobody can lose still
  ends. 453 engine and 245 screen tests pass.
- ✅ **Phase 6, online multiplayer**: done, all 11 steps (6.1 to 6.9), marked done by the owner on 10 December after CI passed. The three "Phase done when" checks with real people were not run yet and stay unticked. **6.1** done: the server keeps
  rooms in memory: create a room, join it by a four-letter code, leave; each
  room has a player limit, every seat a unique name and colour, and a host;
  the last player out closes the room. 27 server tests pass. **6.2** done:
  one typed list of messages in `shared/src/protocol.ts` for rooms and moves
  (the server passes moves and never sends a game state); a wrong message name
  or payload is a type error in the client and the server. Not yet connected to
  Socket.IO (6.3). On 10 December the owner decided how rooms, watching,
  leaving and idle players work (SPEC.md Part 2, C2); that added steps 6.1b and
  6.2b and changed 6.5, 6.6, 6.7 and 6.9. The messages for watching, public and
  private rooms and the room list come with 6.1b. **6.2b** done: a card is now
  picked at random, with the game's generator, from the cards of its deck not
  yet drawn, so no browser can know the next one; a held jail card is left out
  until it is used.
  **6.3** done: the server keeps rooms and games over Socket.IO, numbers each
  move and adds a random value, and every browser runs the game from the moves
  with `applyMove`, so dice and cards online come from numbers nobody knew
  before. A test plays 400 moves with three browsers over real sockets and
  checks that they agree after every one.
  **6.4** done: the same game screens play online; `?online` opens a page to
  create or join a room, and each browser shows only its own player's buttons,
  with a live "looking at your offer" sign for trades. Refreshing loses your
  seat until 6.5.
  **6.1b** done: a room is public (in the room list, `rooms:list`) or private
  (found only by its 6-letter code); anyone with a code can watch a room
  (`room:watch`), getting the game so far and every move, without a seat; a
  connection that tries 10 wrong codes in a minute must wait. The `?online`
  page asks public or private; watching on the screen comes with Phase 7.
  **6.5** done: a refresh or a lost connection brings you back to your seat
  (a secret token kept in the tab) and replays the game; after a server
  restart the browsers open the room again from their own copies of the
  moves (copies that differ end the game); a page built from other rules is
  asked to reload.
  **6.6** done: the server follows each game to run the turn clock (decided
  by the owner): a player who doesn't play for 90 s, or loses the connection
  on their turn and isn't back in 30 s (another player may add 1 minute), is
  removed by a move from the server, and their property goes back to the
  bank; Leave game removes at once. The server also closes auctions when
  their countdown ends. A player card shows a lost connection with an icon,
  the countdown and "+1 minute".
  **6.7** done: after 30 s without a move from a connected player the
  server opens a vote to kick them; the others press Kick, and when all of
  them agree the engine removes the player (a vote that isn't unanimous
  removes nobody, and the player playing closes it). The host role passes
  on when the host is removed from the game.
  **6.8** done: room chat for the players, in the waiting room and during
  the game, in a column to the left of the board; watchers can read it.
  Messages are plain text of at most 200 characters, or voice messages of
  up to 30 s (recorded with the microphone; the page must be on https or
  localhost). The server keeps the latest 50 messages for players who arrive
  or come back, with the sound of the latest 10 voice messages.
  **6.9** done: the server checks the shape, size and speed of every message
  and cleans up names; a game restored after a restart is accepted only from
  copies the server itself signed (needs the `MOVE_KEY` setting on the host).
- ✅ **Phase 7, Lobby and room screens**: done, all 6 steps. **7.1** done: the address says
  what opens (`client/src/route.ts`, no router library): `/room/KQWXZT` is a
  room and opens online play; the code is put in the join box with "You were
  invited to room …", and a tab that already has a seat in that room comes
  back to it. While in a room the address is the room's link (kept after a
  refresh). **7.2** done: `/` is the home page: a name (remembered), **Play**
  (joins a public room that is waiting for players, or opens one), **Create a
  room** (2 to 6 players, public or private), a code box with **Join** and
  **Watch**, and the list of public rooms (refreshed every 5 s) with Join for
  those taking players and Watch for any. A watcher sees the game with no
  buttons, reads the chat but can't write, and presses "Stop watching". The
  one-screen game moved to `/local` (`/?seed=…` still opens it). After leaving
  a room the address is `/`. After the owner's first look the lobby pages
  (home, waiting room, "new version") are plain pages with a card, without the
  board: the board appears only when the game starts. The board also now
  fills the window (up to 1400 px instead of 960) and is centred, with the
  columns beside it counted exactly. **7.3** done: in the waiting room each
  player picks their own colour (`seat:color`; a colour another seat has is
  shut, on screen and on the server) and everyone sees it change at once,
  as they see players join and leave; the host's Start button waits for 2
  players. The swatches are shared with the new game screen
  (`ColorPicker.tsx`). **7.4** done: the host chooses the house rules in the
  waiting room (starting cash, players, auctions, double rent on a full set,
  the Holiday pot, rent in jail; `room:settings`); everyone else sees them
  as they change, and the game starts with them. **7.5** done: the waiting room has
  the invite link with **Copy link** ("✓ Copied"); opening the link asks only
  for a nickname, then joins, or offers to watch a game already started.
  **7.6** done: no blank or broken screens. A room not found, a full room
  and a game already started each get a screen that says so (the last two
  offer Watch); so does being let go from a room (it closed, the seat went
  to another tab, it was given up). A server that can't be reached gets a
  screen with Try again; a lost connection during a game or in the waiting
  room a banner (the seat is kept). A player taken out of the game is told
  why, and can watch on or leave. A crash anywhere shows a page with Reload.
- 🎨 **Phase 8, Polish**: 6 of 9. **8.0** done (tokens and tile icons).
  **8.2** done (taken before 8.1, which waits for the game's name): money
  flies from the payer to the receiver, and a tile shows when it is bought,
  built on, sold from, mortgaged or drawn from. **8.7** done: the dice roll
  like real dice (thrown, tumbling, bouncing, rolling over an edge and
  settling on the number), each theme its own way, and Model city has dice of
  its own. **8.3** done: the dice, steps, money, turns, purchases, cards,
  auctions, trades and the jail have short, quiet sounds; online a screen is
  silent about other players' money, turns and offers.
  **8.4** done (22 December 2026, taken before 11.7 at the owner's request): on
  a phone the game is one screen that never scrolls, after the owner's
  pictures: the players along the top, the board as wide as the phone (and up
  to a third taller), the latest news under it, and Properties, Trade and
  History in a bar at the foot, each a sheet that slides up (the menu and the
  chat open from the top). The dice hop when they are ready and a tap rolls
  them ("Tap to roll" comes after 15 s); nothing shows while a piece moves, and
  a turn passes by itself (no End turn). The phone buzzes on the player's turn
  online and stays awake while a game is played; the menu has full screen. A phone always
  shows Model city. Held sideways, the board stands on the left. The browser
  check plays a game on a phone too.
  **8.8** done (24 December 2026): a loading page fetches the game's pictures before
  the first page opens, and the browser keeps them; the walking pieces' big sheets come
  in the background, this game's characters first.
  **8.10** done (25 December 2026): a player can block another (for themselves only) and
  report a message or a player, which reaches the team's Discord channel.
- 🎸 **Phase 10, Theme boards**: started, 7 of 8. A game has a theme: the host picks it in the waiting room (or
  the players on the setup screen), and the board, pieces, dice, cards and every name change for everyone. There
  are two: **Model city** (Phase 11), and since **10.7** **Last Encore**, a rock world tour
  ([docs/THEMES.md](docs/THEMES.md); its design sheet is [docs/last-encore/sheet.html](docs/last-encore/sheet.html)).
  General, the look the game always had, was removed on 22 December 2026. 10.8, the playtest: played by machine,
  and next with real players.
- 🏙️ **Phase 11, Model city look**: 8 of 11. **11.1** to **11.6**, **11.10** and **11.11** done, and part
  of 11.7 ([docs/MODEL-CITY.md](docs/MODEL-CITY.md), section 2, lists
  them): 3D characters, houses and hotels, the new property card and picture
  cards, all in the Model city theme; and a new home page, waiting room and
  invite page, the same for every theme. Since 18 December 2026 it is a night
  look: all of these pages and the Model city theme are dark, and colours fade
  from one theme to the next. **11.10** (added 23 December 2026): the waiting room
  shows the picked theme's board in 3D, with the players' characters standing under it
  and moving at random. **11.11** (added 28 December 2026): the first page, drawn new: two
  heroes on the board under a full moon, a name and one large Quick Play. **Next: the rest of 11.7
  (message pages and the one-screen setup page).**
- 🚀 **Phase 9, Launch**: 6 of 9. **9.9** (28 December 2026) done: a new player agrees once, with one button. **9.1** and **9.2** done early (before Phase
  8): the page on Cloudflare Pages, the server on Render. **9.6** (added 24
  December 2026) done: the page and the server are one Cloudflare Worker, with
  the rooms in a Durable Object and plain WebSockets in place of Socket.IO
  (SPEC.md Part 2, D). **9.7** (added the same day) done: open rooms are saved, so
  they survive a restart, also before their game starts. **9.3** is nearly done: the game is live at
  https://spinit.komnlabs.com since 24 December 2026; a game on two real devices, a
  spoken message and a deploy during a game are still to check.
  (Still to do by hand from Phase 6: 4 players on 2 devices, and the owner's
  two-browser trading check.)
- 🤖 **Phase 12, Computer players**: planned 22 December 2026, 8 of 9. Bots
  with real first names fill public rooms at natural times, can be added by
  the host or to a local game, and play, trade and chat like people, marked
  with a small robot ([docs/BOTS.md](docs/BOTS.md)). Akindu builds it,
  alongside Phase 11. **12.1** done: the bot brain plays a whole game
  (`shared/src/bots/`), in four styles with human mistakes, and `npm run
  check:bots` plays tournaments. **12.2** done: bots trade (`trading.ts`):
  they answer offers by what a trade is worth to them, never give a set
  away cheaply, and send their own offers, mostly to complete a set; one
  bot wins about 70 % against three trading checker players. **12.3** done:
  `botDelay` (human pauses, quick and slow styles, never over 20 s) and 151
  names with `pickBotName`. **12.4** done: players can be
  bots (`Player.bot`), and a game ends when only bots are left (`onlyBotsLeft`).
  **12.5** done: the setup page lets each seat be a person or a bot, bots play
  a local game by themselves (`useLocalBots`) and carry a robot mark.
  **12.6** done: the host adds bots in an online room; one person's browser
  (the bot runner) plays for them, and another takes over if it leaves
  (`npm run check:online`). **12.7** done: a public room fills itself
  with bots at natural times, and a person who arrives takes the newest bot's
  seat. **12.8** done: bots chat
  now and then with written lines and say yes when asked if they are bots.
  **12.9** built, waiting for the
  owner's playtest of a public room that fills with bots (checks: bot games in
  `check:full`, a whole online game with bots, `check:online` with a phone).
- 📱 **Phase 13, Mobile**: planned 22 December 2026, 9 of 12. **The main
  target now.** Every page works in a phone browser (upright, sideways, and
  tablets with the computer layout made for touch), then the game installs to
  the home screen like an app and sends notifications
  ([docs/MOBILE.md](docs/MOBILE.md)). It builds on 8.4's phone game screen.
  The Android app (13.11) is built and waits for a real phone ([docs/ANDROID.md](docs/ANDROID.md)), and so
  does the iPhone app (13.12, [docs/IOS.md](docs/IOS.md)).
  **13.1** (join on a phone), **13.2** (windows in a game on a phone), **13.3** (the other pages on a phone), **13.4** (coming back after switching apps), **13.5** (gestures and board zoom), **13.6** (tablets), **13.7** (lighter on data and battery), **13.8** (install to the home screen) and **13.9** (notifications) are built; the last two not tried on real phones yet, and 13.9 waits for its keys on the live server (README.md). **13.10**: its checks are built. **Next: the playtest on four real phones** ([docs/PLAYTEST.md](docs/PLAYTEST.md)). The owner's 11.8 will rebuild the results page: it must keep working on a phone, which the phone browser check looks at.
- 📊 **Phase 14, Admin dashboard**: planned 22 December 2026, 12 of 12 built. A
  private page at `/admin` (secret key) shows the games being played now,
  visitors per day, their countries and game stats, kept in Cloudflare's own
  free database (D1; the plan was rewritten for Cloudflare on 27 December, and
  has 12 steps since the owner's list of that day). Its
  data holds a visitor's country, never the internet address
  ([docs/ADMIN.md](docs/ADMIN.md)). **14.1** (admin
  login and live games), **14.2** (the database), **14.3** (countries), **14.4** (visits), **14.5** (game records), **14.6** (overview, visitors and countries), **14.7** (games and fair play), **14.8** (server page and its browser check), **14.9** (one game, opened up), **14.10** (board page), **14.11** (links for posts) and **14.12** (coming back) are built: all 12. The owner still signs off the phase on the live site. They decided on 27 December to go live with 14.12's question without anyone with legal knowledge having read it.
- 🏰 **Phase 16, Crownmere**: planned 29 December 2026, 7 of 9. A medieval kingdom as the third theme, with £, eight metal
  miniatures and a jailer in place of the police van ([docs/CROWNMERE.md](docs/CROWNMERE.md)). **16.1**, the guide,
  **16.2**, a money sign for each theme, **16.3**, the words, **16.4**, the board and its cards, **16.5**, the windows and pages, **16.6**, the dice, and **16.8**, the jailer, are done; no player can pick it yet.
  **Next: the rest of 16.7, the pieces.** The knight, queen, wizard and ranger are in the game, and stand in, in other colours, for
  the four pictures the owner still makes: the dragon, the warhorse, the lion and the castle tower.

**What you see in the browser today:** a setup screen where you choose 2–6
players (names and colours), then a hot-seat game in Model city, played by
the real rules:
rolling, moving, buying, rent, tax, cards and jail, with one button per allowed
action. Declining a tile opens an auction (see below). A panel beside the board
shows every player's cash (with a brief "+$200" / "−$14" as it changes), their
jail status, jail cards and holiday, and whose turn it is. Landing on an
unowned tile opens a Buy dialog with the tile's card (price, rent table, house
cost); without enough cash, Buy is disabled and the engine says why. Owned
tiles have a band in the owner's colour; clicking a tile (or a property in the
panel) shows its card (the rent charged now highlighted) and owner, or what
the tile does. A drawn Surprise or Treasure card pops up first; its effect (moving,
paying) plays after 5 seconds, at the same time for everyone. A player starting their
turn in jail sees the attempt number and Roll for doubles, Pay $50 fine and
Use jail card. On their turn, clicking one of their own tiles adds buttons
to build houses and hotels (evenly), sell them back, and mortgage or
unmortgage it, with each button's price and, when it can't be used, the
reason; the board shows houses, hotels and greyed-out mortgaged tiles. Under
the players, "Red's properties" shows the current player's tiles as compact
cards, a line per colour set, with their houses, hotel or mortgage, a gold
frame on whole sets and a "+🏠" tag where they can build; a click opens the
tile. A set just completed shines once. Landing exactly on Start pays $300
(passing it $200); Holiday skips the next turn (after doubles it only ends
the turn); Income Tax offers $200 or 10% of the money received since the
player's last turn, with an ⓘ explaining it but no amount. Prisoners sit
behind bars on the Jail corner, visitors outside; landing on Go to Jail sends
a police van with lights and a siren (switch sound off in the footer).
Landing on a tile nobody owns offers Buy or "🔨 Auction it" (no "don't buy":
a tile that isn't bought goes to auction). The auction window shows the tile
and its rent card, the player in front with the price (and the last raise,
"+$10"), a countdown bar with "Closing in 7…", whose bid it is (the next
player in line, with a "Pass ›" link that hands it to the next one) and three
buttons that show the price they would make over the raise: $112 / +$2,
$120 / +$10, $210 / +$100. A button the engine refuses is greyed out, with
its reason as the tooltip. The bar runs 10 seconds and starts again on every
new bid, and nothing else ends the auction (no end button): when it runs out
the highest bidder pays and gets the tile, and with no bid nobody does: the
tile stays unsold.
Trading: on your turn, "⇄ Trade" on another player's card opens the trade
builder; the offer sent pops up for that player (Accept, Change offer,
Decline, or close it to answer later) while play goes on, and waits in a list
under the players, where it can be opened again or withdrawn.
Under the buttons a line says what to do next ("Doubles! Roll again."), and
Space rolls or ends the turn. A game log of every event is kept (newest
first, a heading per turn, the whole game) but not shown during play: it
appears on the results page. The game and its log are saved in the
browser, so a refresh keeps them; "New game" goes back to the setup screen
with the same players filled in. A player who can't pay in full shows below
$0 and raises the money on their turn before playing on: until then Roll dice,
End turn and the jail buttons are faded, and pressing one (or Space) flashes
the money. Or they declare bankruptcy (a link under the buttons, which asks
first) and leave the game. When one player is left, a results page opens with
confetti and a short tune: the winner, everyone's place, the winner's money
and property, a graph of the estimated win chances and the whole game log,
with Play again, Change players and Look at the board.

## Overview

| Phase | What | Size | Steps done | Result |
| --- | --- | --- | --- | --- |
| 0 | Foundation | – | 6 / 6 ✅ | Board and dice demo in the browser ✅ |
| 1 | Game engine core | L | 9 / 9 ✅ | A full turn works by the rules, in tests ✅ |
| 2 | Local game screen | M | 9 / 9 ✅ | Basic game playable in one browser ✅ |
| 3 | Building and mortgages | M | 8 / 8 ✅ | Houses, hotels, mortgages work ✅ |
| 4 | Auctions and trading | L | 7 / 7 ✅ | Players can bid and trade ✅ |
| 5 | Debt, bankruptcy, winning | M | 6 / 6 ✅ | **Full game playable locally** 🎉 ✅ |
| 6 | Online multiplayer | L | 11 / 11 ✅ | Friends play on different computers ✅ |
| 7 | Lobby and room screens | M | 6 / 6 ✅ | Join a game from a link |
| 8 | Polish | M | 6 / 9 | Looks and feels finished |
| 9 | Launch | S | 6 / 9 | Live on the internet |
| 10 | Theme boards | L | 0 / 8 | Choose a themed board |
| 11 | Model city look | L | 8 / 11 | The approved new design, as a theme |
| 12 | Computer players (bots) | L | 8 / 9 | Bots fill rooms and play like people |
| 13 | Mobile | L | 9 / 12 | Every page on a phone, then an app to install |
| 14 | Admin dashboard | L | 0 / 8 | The owner sees live games, visitors and their countries |
| 16 | Crownmere | L | 7 / 9 | A medieval kingdom as a third theme |

Phase 11 comes before 8.5 and 10.3: they work on the pages it rebuilds.
Phase 13 (mobile) runs alongside Phase 11 and keeps every page it rebuilds working on a phone.

---

## Phase 0: Foundation ✅

**Goal:** a working project that shows the board in the browser.

- [x] **0.1 Monorepo setup**
  - Build: `shared/`, `server/`, `client/` with TypeScript, npm workspaces, Vitest.
  - Achieve: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build` all work.
- [x] **0.2 Server–client connection**
  - Build: Express + Socket.IO server; client connects through the Vite proxy.
  - Achieve: the page shows "Server connected".
- [x] **0.3 Board data**
  - Build: 40 tiles with names, prices, rents, house costs in `shared/src/board.ts`.
  - Achieve: tests confirm 40 tiles, 8 colour groups, 4 stations, 2 utilities.
- [x] **0.4 Board in the browser**
  - Build: 11×11 CSS grid, tile and board components.
  - Achieve: all 40 tiles in the right places, colour strips facing the centre.
- [x] **0.5 Dice demo**
  - Build: Roll dice button, dice animation, step-by-step movement, game log.
  - Achieve: pieces move by the dice total, turns rotate, doubles roll again.
- [x] **0.6 First commit**
  - Build: set the git name and email, commit everything.
  - Achieve: `git log` shows the first commit. (Done as one PR per phase for
    Phases 0 and 1, in the private repository `RanaweeraYHGR/monopoly-game`.)

## Phase 1: Game engine core · L ✅

**Goal:** a complete turn works by the rules, proven by tests. No UI work in this phase.
**Where:** `shared/src/`

- [x] **1.1 Game state model**
  - Build: full `GameState`: players, who owns each tile, buildings, mortgages,
    turn number, doubles count, the decision the game is waiting for, card decks.
    Add `createGame(settings, players)`.
  - Achieve: a new game for 2–6 players starts with everyone on Start with the
    starting cash; tested.
- [x] **1.2 Actions and `applyAction()`**
  - Build: an `Action` type (roll, buy, decline, end turn, …) and
    `applyAction(state, playerId, action)` that returns the new state and a list of events
    such as "moved", "paid rent" and "bought".
  - Achieve: wrong-player and wrong-time actions are rejected with a reason;
    the old state is never changed; tested.
- [x] **1.3 Seeded dice**
  - Build: a random number generator created from a seed, passed into the engine.
  - Achieve: the same seed and the same actions always give the same game.
- [x] **1.4 Turn flow and movement**
  - Build: roll → move → resolve the tile → end turn. Doubles roll again; three
    doubles in a row go to jail. Passing or landing on Start pays $200.
  - Achieve: tests cover a normal turn, doubles, three doubles and passing Start.
- [x] **1.5 Buying property**
  - Build: landing on an unowned tile waits for buy or decline. Buying takes the
    cash and sets the owner. Declining leaves it unowned (auctions come in Phase 4).
  - Achieve: can't buy without enough cash; can't buy an owned tile; tested.
- [x] **1.6 Rent**
  - Build: property rent (double for a full colour set), stations by how many
    the owner has, utilities by dice total. No rent on your own tiles.
    Every cash change goes through one `payment` event (from, to, amount, reason).
  - Achieve: a test for every rent case in the rule table below.
- [x] **1.7 Tax tiles**
  - Build: pay the tax to the bank, or into the Holiday pot when that setting is on.
  - Achieve: cash goes down by the right amount; the pot works when switched on.
- [x] **1.8 Jail**
  - Build: Go to Jail tile, pay the $50 fine, roll doubles to leave, must pay
    after the 3rd failed roll, use a "get out of jail" card. Landing on Jail by
    dice is "just visiting".
  - Achieve: tests cover every way into and out of jail.
  - *Changed in 5.4 after playtests:* paying the fine, using a card and the
    third failed roll now end the turn without moving (see "Rule decisions").
- [x] **1.9 Surprise and Treasure cards**
  - Build: 16 cards per deck in our own wording (`shared/src/cards.ts`). Effects:
    get or pay money, move to a tile, move back, go to jail, keep-a-jail-card,
    pay or collect from each player, repairs per building. Decks are shuffled
    with the seed; a drawn card goes to the bottom, so a deck never runs out.
    *Changed before 6.3 (SPEC.md Part 2, C):* nothing is shuffled; a card is
    picked at random as it is drawn, from the cards not yet drawn this round.
  - Achieve: every effect type has a test.

**Phase done when:**
- [x] Every rule above has a unit test.
- [x] A simulation test plays 500 random turns with 4 players with no errors,
      and money is accounted for (nothing is created or lost by mistake).
      (`shared/src/simulation.test.ts`: checks money and state after every action.)

## Phase 2: Local game screen · M ✅

**Goal:** play the Phase 1 rules in one browser, taking turns.
**Where:** `client/src/`

**Design decisions for this phase:**
- **The screen has no rules.** Which buttons show comes from
  `availableActions(state, current.id)`; every click calls
  `applyAction(state, current.id, action)`. Taking turns on one screen means
  the acting player is always the current player.
- **Show events one at a time, then the real state.** `applyAction` returns
  the final state at once, plus events. The screen keeps a "view" (positions,
  cash, owners, dice) and plays the events in order: dice animation, moving
  tile by tile, cash changes, card pop-ups. When the queue is empty the view is
  replaced with the engine's state. In development, log a console warning if
  the two differ: it means an event is missing.
- Buttons are disabled while events are playing.
- **Layout:** the board on the left, a side panel on the right (players, then
  the log); dice and the action buttons in the centre of the board. Phones come
  in Phase 8.
- **Planned files:** `game/useLocalGame.ts`, `game/eventQueue.ts`,
  `game/describeEvent.ts`, `screens/SetupScreen.tsx`, `screens/GameScreen.tsx`,
  `panels/PlayerPanel.tsx`, `panels/GameLog.tsx`, `game/ActionBar.tsx`,
  `dialogs/BuyDialog.tsx`, `dialogs/TileDetails.tsx`, `dialogs/CardPopup.tsx`.
- **Client tests:** add Vitest to `client/` for pure helpers (event queue,
  `describeEvent`). Check screens in a real browser.

- [x] **2.1 Connect the engine**
  - Build: a `useLocalGame` hook that runs the real engine in the browser and
    animates the events it returns. Remove the demo.
  - How:
    - The hook holds `GameState` (the truth) and an event queue. It exposes the
      view, `available` (from `availableActions`), `act(type)` and a `busy` flag.
    - Reuse the demo's dice animation and tile-by-tile hop for `diceRolled` and
      `moved`; a negative `steps` moves backwards. `wentToJail` jumps straight to Jail.
    - Seed: random by default, or `?seed=abc` in the URL, so a bug can be replayed.
    - Save the state in `localStorage` after each action so a refresh doesn't
      lose the game. Add a "New game" button that clears it.
    - If `applyAction` rejects (shouldn't happen when buttons come from the
      engine), show the reason in a small message and log it to the console.
    - Delete `game/useDemoGame.ts` and `demo.ts`.
  - Done: `game/useLocalGame.ts` (the hook), `game/eventQueue.ts` (pure replay
    helpers, tested by replaying 3000 random engine actions), and
    `game/describeEvent.ts` (log sentences, tested for every event, done early
    from 2.9). Two default players until 2.2. Temporary buttons in `App.tsx`
    until 2.8. Long moves (cards) hop faster, at most 2.4 s.
  - Achieve: moves, rent and jail in the browser follow the real rules.
- [x] **2.2 New local game screen**
  - Build: choose 2–6 players with names and colours, then start.
  - How: a list of player rows (name, pick from about 8 distinct colours), add
    and remove rows, and a Start button. Call `createGame`; show a
    `GameSetupError` message as it is (it's already readable). Use default
    settings for now; the settings screen comes in 7.4. Shown when there's no
    saved game.
  - Done: `screens/SetupScreen.tsx` on the empty board; the row helpers
    (`screens/setupRows.ts`: 8 colours, add, remove, "Player n" names) are
    unit-tested. A colour another player has is greyed out. "New game" returns
    here with the last players filled in. The game view moved to
    `screens/GameScreen.tsx`; `useLocalGame` now returns `status: "setup"` or
    `"playing"`.
  - Achieve: a game starts with the chosen players.
- [x] **2.3 Player panel**
  - Build: each player's name, colour, cash and owned properties; whose turn it is.
  - How: players in turn order; the current one highlighted. Cash below $0 in
    red. Owned tiles from `ownedTiles()`, shown as small chips in their group
    colour. Badges for "in jail (attempt n of 3)" and held jail cards. Bankrupt
    players greyed out. Cash follows the view, so it changes as `payment`
    events play.
  - Done: `panels/PlayerPanel.tsx` to the right of the board; badges and chips
    from `panels/playerSummary.ts` and money as `$1,500` / `−$40` from
    `game/format.ts` (both unit-tested; the log uses the same format). A brief
    "+$200" / "−$14" appears beside the cash when it changes. Checked in the
    browser over 300 actions: every card matched the engine's state.
  - Achieve: cash updates straight away after every payment.
- [x] **2.4 Buy dialog**
  - Build: pop-up with the tile, price and Buy or Decline buttons.
  - How: open when `stage.type === "awaitingBuyDecision"` and no events are
    playing. Show the tile card (name, group colour, price, rent table). Buy is
    enabled only if `available` contains `"buy"`; otherwise show "You need $X
    (you have $Y)".
  - Done: `dialogs/BuyDialog.tsx` over the middle of the board, with
    `dialogs/TileCard.tsx` (reusable for 2.5) and its tested rent rows in
    `dialogs/tileInfo.ts`. The reason Buy is disabled comes from a new engine
    function, `actionRejection(state, playerId, action)`: the same checks as
    `applyAction`, without applying anything ("You need $260 to buy Goldfield
    and you have $30"). The focus starts on Buy, or on Don't buy when Buy is
    disabled.
  - Achieve: buying updates the owner and cash; Buy is disabled without enough cash.
- [x] **2.5 Ownership and tile details**
  - Build: owner colour marker on tiles; click a tile to see its rent table,
    house cost and owner.
  - How: an owner-coloured border or band on owned tiles. Details for a
    property: rent with 0–4 houses and a hotel, house cost, mortgage value (half
    the price), owner, and current rent (`rentFor`). For a station or utility:
    explain using `STATION_RENT` or `UTILITY_MULTIPLIER`. Other tiles: a short
    explanation (tax amount, what Start, Jail, Holiday and cards do).
  - Done: an owner-coloured band on each owned tile's outer edge. Tiles are
    buttons (click, or Tab then Enter); chips in the player panel open the same
    `dialogs/TileDetails.tsx`, which closes with Close, Escape or a click
    outside and returns the focus. Facts and explanations come from
    `tileFacts` and `tileExplanation` in `dialogs/tileInfo.ts` (tested);
    amounts come from the engine: `rentFor` and a new `mortgageValue(tile)` in
    `shared/src/board.ts`, ready for Phase 3. *(After 2.9, `rentFor` became
    `rentQuote`, which also gives the reason; see "Phase done when".)*
  - Achieve: anyone can see who owns what and what rent it charges.
- [x] **2.6 Card pop-up**
  - Build: shows the drawn Surprise or Treasure card and its effect.
  - How: on a `drewCard` event, pause the queue and show
    `DECK_NAMES[deck]` and `CARDS[deck][cardId].text`. Continue on OK, or by
    itself after a few seconds. The events after it (moving, paying) play only
    after that.
  - Done: `dialogs/CardPopup.tsx` (deck name and icon, card text, OK, a bar
    counting down). `useLocalGame` waits on `game/pause.ts` (OK, Escape, or
    6 seconds, `CARD_MS`), tested with fake timers. Checked in the browser:
    while the card is up, positions and cash are still the old ones, buttons
    are disabled; afterwards the screen matches the engine.
  - Achieve: the player sees the card before its effect happens.
- [x] **2.7 Jail controls**
  - Build: Pay fine, Use card and Roll for doubles buttons while in jail.
  - How: these come from `available` like every other button. In jail, label
    roll as "Roll for doubles" and show the attempt number (`jailTurns + 1` of 3).
  - Done: `game/JailControls.tsx` replaces the plain buttons when a jailed
    player is about to roll: the attempt, a warning on the last try, and the
    buttons from `available`. Pay fine stays visible when it isn't allowed,
    disabled, with the engine's reason. Button labels moved to
    `game/actionLabels.ts` (tested), ready for 2.8. Checked in the browser:
    paying, using a card, a failed roll and a forced last roll all match the
    rules.
  - Achieve: every jail option from step 1.8 works from the screen.
- [x] **2.8 Action bar**
  - Build: show only the actions allowed right now (from the engine), including End turn.
  - How: one button per entry in `available`, with labels (Roll, Buy $X,
    Decline, Pay $50 fine, Use jail card, End turn), in the current player's
    colour. Optional keyboard shortcuts (Space to roll or end turn), noted for 8.5.
  - Done: `game/ActionBar.tsx` holds the buttons (from `available`), the jail
    choices, and while events play "Rolling…", "Moving…" or "Reading the
    card…". A line under the buttons says what to do next (`nextStep` in
    `game/actionLabels.ts`, from the turn stage; warns before a third double,
    using the engine's `MAX_DOUBLES`). Space rolls or ends the turn
    (`shortcutAction`), marked on the button; not in jail, not while a dialog
    is open, not when focus is on a button, tile or text box. For 8.5: more
    shortcuts (B to buy, Escape already closes dialogs).
  - Achieve: it's always clear what the current player can do next.
- [x] **2.9 Game log**
  - Build: a log of every event, with money changes ("Red paid $14 rent to Blue").
  - How: `describeEvent(event, state)` turns each event into a sentence (tile
    names from `BOARD`, player names from the state). Unit-test it for every
    event type and payment reason. *(Done early in 2.1, with tests; a short log
    already shows in the board's centre.)* Left for this step: move the log to
    the side panel, keep more entries with scrolling, newest first, coloured
    dot per player.
  - Done: `panels/GameLog.tsx` under the player panel, newest first, a
    heading per turn ("Turn 12 · Red's turn", the engine's turn number) and a
    dot in the player's colour; scrolls, keeps the last 200 entries
    (`game/log.ts`, tested). The log is saved next to the game
    (`boardGame.localGame.log`), so a refresh keeps it; New game starts it
    again at "Turn 1". The short log in the board's centre is gone. Known
    limit: a refresh during an animation keeps the final state but loses the
    log lines of the events that hadn't played yet.
  - Achieve: you can follow what happened without watching every move.

**Phase done when:**
- [x] 2–4 people can play a basic game on one screen without help.
  *(Signed off by the project owner, 6 December 2026.)*
- [x] No errors in the browser console during a game. *(Checked: 400 actions,
  4 players, on the dev server, which also warns when the screen and the
  engine disagree: no errors, no warnings.)*
- [x] No game rules in `client/`: every decision comes from `availableActions` or `applyAction`.
  *(Buttons, amounts and outcomes all come from the engine. The "Rent now" line
  in the tile details used to work out its own reasons (mortgaged, owner in
  jail, whole colour set); it now words the engine's `rentQuote`, the same
  answer `chargeRent` uses.)*

## Phase 3: Building and mortgages · M ✅

**Goal:** players can develop their properties and raise money.
**Where:** `shared/src/rules/` (3.1–3.3), then `client/src/` (3.5, 3.6)

**Design decisions for this phase:**
- **Tile actions.** Building, selling, mortgaging and unmortgaging name a tile:
  `{ type: "build", tileIndex }` (3.1), `sellBuilding` (3.2), `mortgage` and
  `unmortgage` (3.3). `isGameAction` checks that `tileIndex` is a whole number
  on the board. `availableActions` lists a tile action when it is allowed on at
  least one tile; a new `actionTiles(state, playerId, type)` says which tiles,
  from the same checks, so buttons and rules can't disagree.
- **When:** on your own turn, while the game waits for a roll (in jail too) or
  for the turn to end; not while a buy decision is open. Phase 5 adds raising
  money when a player can't pay.
- **Events:** `built`, `soldBuilding`, `mortgaged`, `unmortgaged`, each naming
  the tile; the money moves in a `payment` event as always.
- **Buildings:** `PropertyState.buildings` is 0–4 houses or 5 for a hotel
  (`HOTEL`). A hotel costs one more house cost and replaces the 4 houses. No
  limit on the number of houses (see "Rule decisions").
- **The screen until 3.5:** the action bar shows only the turn actions (roll,
  buy, …); tile actions get their own controls in 3.5. The log and the
  played-back view follow the new events from the step that adds them.

- [x] **3.1 Build houses and hotels (engine)**
  - Build: needs the full colour set with no mortgages; build evenly across the
    set; pay the house cost; a hotel replaces 4 houses.
  - How:
    - `rules/building.ts`: `checkBuild(state, player, tileIndex)` and
      `build(draft, player, tileIndex)`. Checks, in order: a colour property;
      you own it; you own the whole set; nothing in the set is mortgaged; not
      already a hotel; even building (the tile has the fewest buildings in its
      set, so a hotel needs 4 houses on every tile of the set); cash for the
      house cost. Each rejection says what to do ("Build on Coral Bay first:
      houses go up evenly across a set").
    - Event `built` (tile, new building count, cost) and a `payment` with
      reason `building`.
    - The tile-action machinery from the design decisions: `tileIndex` in
      actions, `actionTiles`, `isGameAction`. `play()` in `testUtils.ts` also
      takes whole actions.
    - The simulation checks after every action that buildings stand only on
      whole, unmortgaged sets and stay even; a new random game gives each
      player a colour set at the start, so building happens often.
    - Client: a log sentence, the view applies `built`, `viewDifferences`
      compares buildings.
  - Done: `rules/building.ts` with 21 tests in `building.test.ts` (each check
    and its message, hotels, stages, rent after building); `actionTiles`,
    `isTileActionType` and `isTurnActionType` in the engine; `HOTEL` in
    `board.ts`. Test helpers: `play()` takes whole actions, plus `giveSet`,
    `turnActions` and `randomAction`. A new 300-turn random game starts each
    player with a colour set and builds up to hotels; every random game checks
    buildings stay even and on whole, unmortgaged sets. Ordinary random games
    never complete a set (no trading yet). On screen: the log says "Red built
    a house on Mudbrook for $50 (3 houses now)" or "… built a hotel …"; the
    action bar keeps showing only turn actions (`available` is filtered with
    `isTurnActionType`). Checked in the browser with a set owned: only Roll
    shows, no console errors.
  - Achieve: uneven building and building without the set are rejected; tested.
- [x] **3.2 Sell buildings (engine)**
  - Build: sell back for half the house cost, evenly across the set.
  - How: `sellBuilding` in `rules/building.ts`. Checks: your tile has a
    building; even selling (the tile has the most buildings in its set).
    Selling a hotel leaves 4 houses. Pays half the house cost, rounded down
    (`buildingSaleValue(tile)` in `board.ts`). Allowed with any cash, since it
    raises money. Event `soldBuilding`, payment reason `buildingSale`; log
    sentence and view as in 3.1.
  - Done: `checkSellBuilding` and `sellBuilding` in `rules/building.ts`,
    `buildingSaleValue` in `board.ts`, 17 new tests in `building.test.ts`
    (payment and counts, hotel back to 4 houses, even selling, any cash,
    stages, rent after selling). The game checker knows `soldBuilding` and
    `buildingSale`, checks each sale against what changed, and now checks
    that only a tile's owner builds on or sells from it. It caught the
    screen's playback missing `soldBuilding` before the client was updated.
    Log: "Red sold a house on Mudbrook for $25 (2 houses left)", "… sold the
    hotel … (4 houses left)". Random players now build and sell (about 1,700
    of each per check). Deep run: 270 games, 514,077 actions, no problems.
  - Achieve: cash and building counts are correct; tested.
- [x] **3.3 Mortgage and unmortgage (engine)**
  - Build: mortgage only with no buildings in the set; get 50% of the price;
    pay back 55% to unmortgage.
  - How: `rules/mortgage.ts`. `mortgage`: a tile you own (stations and
    utilities too), not mortgaged, with no buildings anywhere in its colour
    set; pays `mortgageValue(tile)`. `unmortgage`: pays the bank
    `unmortgageCost(tile)`, 55% of the price rounded up (e.g. $33 for a $60
    tile); needs the cash. Events `mortgaged` and `unmortgaged`, payment
    reasons `mortgage` and `unmortgage`. Rent is already waived on mortgaged
    tiles (3.4), and a whole set still doubles rent with one tile mortgaged.
    `viewDifferences` compares `mortgaged`.
  - Done: `rules/mortgage.ts` (`checkMortgage`, `mortgage`, `checkUnmortgage`,
    `unmortgage`), `unmortgageCost` in `board.ts`, 24 tests in
    `mortgage.test.ts` (amounts and rounding, stations and utilities, any cash
    to mortgage, cash needed to unmortgage, "Sell the houses on … first", no
    rent while mortgaged, double rent kept on the rest of the set, no building
    until paid off). Log: "Red mortgaged North Station for $100", "Red paid
    $110 to unmortgage North Station". The game checker knows the new events,
    "no rent on a mortgaged tile" now has to happen (it did, about 1,000
    times), and two gaps found by breaking rules on purpose are closed: it
    works out mortgage, payoff and sale amounts itself from "Rule decisions"
    instead of asking the engine, and checks that a player's own spending
    (buy, build, unmortgage, fine) never leaves them below $0. Deep run: 270
    games, 1,002,305 actions, no problems.
  - Achieve: tested, including "can't mortgage with buildings".
- [x] **3.4 Rent with buildings (engine)** (done early, in step 1.6)
  - Build: rent from the rent table by building count; no rent on mortgaged tiles.
  - Achieve: tests for 0–4 houses, a hotel and a mortgaged tile.
- [x] **3.5 Manage properties screen**
  - Build: build, sell, mortgage and unmortgage controls for your own tiles.
  - How: a "Manage properties" button for the current player (in the action
    bar, when any tile action is available) opens `dialogs/ManageDialog.tsx`:
    their tiles grouped by colour set, each with its buildings, mortgage state
    and Build $X / Sell +$X / Mortgage +$X / Unmortgage $X buttons. A button
    is enabled when `actionTiles` includes the tile; otherwise it shows the
    reason from `actionRejection`. `act` takes a whole `GameAction`. The
    dialog stays open between actions so a player can build several houses.
  - Done: `dialogs/ManageDialog.tsx`, opened by "🏠 Manage properties" under
    the action buttons (also in jail) whenever the engine allows a tile
    action. Rows, labels and reasons come from `dialogs/manageInfo.ts`
    (tested): each tile shows its houses or "Mortgaged", buttons with the
    engine's prices ("Build hotel $50", "Sell house +$25", "Mortgage +$30",
    "Unmortgage $33"), and one hint under the row with the most useful
    reason (e.g. "…you don't own Clayton Row"); every disabled button also
    has its reason as a tooltip. Cash at the top follows the playback.
    Buttons wait while events play. Done, Escape or a click outside closes
    it. `useLocalGame` now gives `canManage`, and `act` takes a whole
    action. Checked in the browser: built both brown tiles to hotels, sold
    them evenly (uneven refused), mortgaged and unmortgaged; cash, statuses,
    log and the saved game all matched; no console errors. For 8.5: a
    keyboard shortcut to open it.
  - Achieve: every action from 3.1–3.3 works from the screen.
- [x] **3.6 Board visuals**
  - Build: houses and hotels drawn on tiles; mortgaged tiles greyed out.
  - How: up to 4 small house marks, or one hotel mark, on the tile's inner
    edge; a mortgaged tile greyed with a "Mortgaged" stripe. Drawn from the
    view, so they change as events play. Tile details and the player panel's
    chips show the same.
  - Done: `board/Tile.tsx` draws up to 4 white houses or one dark hotel
    (outlined, so they show on every set's colour) in the colour strip, and
    greys out and hatches a mortgaged tile with "Mortgaged" in place of its
    price. The tile's label says it too ("Ember Road, owned by Red, a hotel"),
    from `propertyStatus` in `board/theme.ts` (tested). Player panel chips
    show "🏠2" or "🏨"; tile details have a Buildings row. Checked in the
    browser: every owned tile matched the state; a house built from the
    Manage dialog appeared on the board straight away; no console errors.
    Added after a playtest: clicking one of your own tiles on your turn opens
    its details with the same Build / Sell / Mortgage (or Unmortgage) buttons
    as the Manage dialog (`manageRow` in `dialogs/manageInfo.ts`), with the
    engine's reason when a button is off. The rent row charged now is
    highlighted ("· now", from `currentRentRow` in `dialogs/tileInfo.ts`,
    which follows `rentQuote`). Other players' and unowned tiles show no
    buttons. Checked in the browser: built 4 houses evenly and mortgaged a
    station from tile windows; the highlight, board, log and saved cash
    ($1,200) all matched; no console errors.
    Second playtest round: the "Manage properties" button and dialog are
    gone; the side column shows "Red's properties" (`panels/PropertiesPanel.tsx`,
    from `manageGroups`) in place of the game log, which is still kept and
    saved for the winner screen (5.4). The tile window is smaller (also the
    Buy dialog's card), shows only the owner under the card (plus "Rent now:
    None…" when no rent is charged), and its buttons use emoji icons (🏠/🏨
    build, 💰 sell, 🏦 mortgage, 🔑 unmortgage) because arrow symbols were
    missing from some fonts. Rechecked in the browser, no console errors.
  - Achieve: the state of every property can be seen from the board.
- [x] **3.7 Playtest rules: Start, Holiday and Income Tax** *(added after a playtest)*
  - Build: landing exactly on Start pays $300 instead of $200; landing on
    Holiday skips the player's next turn (arriving on doubles only cancels
    the extra roll); on Income Tax the player chooses $200 or 10% of their
    income this round. Separate icons for the two taxes; a drawn jail
    for the Jail corner.
  - How: engine first (`shared/src/rules/move.ts`, `tax.ts`, `turn.ts`), then
    the checker, then the screen. Income is the money received since the end
    of the player's last turn (one full round, so rent collected in other
    players' turns counts); mortgage loans don't count. The owner chose this
    over "income and spending" (which would tax buying) and over cash.
  - Done: `LAND_ON_START_BONUS` and a `landedOnStart` payment (also from
    "Advance to Start" cards). `Player.onHoliday`, set by landing on Holiday
    without doubles (event `wentOnHoliday` with `missesNextTurn`; the turn
    ends either way), cleared when `endTurn` skips that
    player (event `turnSkipped`; several in a row are skipped in turn and
    it can't loop). Income Tax has `percent: 10`: landing waits at the new
    stage `awaitingTaxChoice` with actions `payTaxFlat` and `payTaxPercent`
    (10% of `Player.incomeThisRound`, rounded down, counted in `transfer`
    and reset when the player's turn ends); Luxury Tax stays a flat $100.
    The game checker knows all of it (amounts written out from the rule
    table, its own count of each player's income, the holiday facts in
    `checkState`), and 12 deliberate bugs (wrong amounts, tax on cash, a
    mortgage counted as income, no skip, a skip after doubles, no choice, …)
    each failed both the tests and the checker. Screen: "Pay $200" / "Pay 10%
    of income" buttons. On the owner's wish the screen never shows the
    amount or the income: players judge from what they remember receiving,
    and an ⓘ "How is 10% worked out?" panel (`game/TaxInfo.tsx`,
    `taxInfoLines`) explains what counts and that 10% costs less below
    $2,000 received. Also an "On holiday · misses next turn" badge, log
    sentences, tile explanations, captions ("Pass $200 · Land $300",
    "$200 or 10%"), 🧾 Income Tax, 💎 Luxury Tax and a barred cell window
    (`board/JailIcon.tsx`) on Jail. Checked in the browser: Red, with $480
    income this round, paid 10% ($48), ended the turn, Blue's holiday turn
    was skipped and Green played; no console errors.
  - Achieve: each rule works in random games (`npm run check:games`) and in
    the browser.
- [x] **3.8 Jail corner, police van and building icons** *(added after a playtest)*
  - Build: prisoners drawn inside a barred cell on the Jail corner, visitors
    outside it; a simple Go to Jail tile with a robbery feel; landing on Go to Jail
    sends a police van (siren, flashing red and blue lights) from the Jail,
    past Holiday, to the player, and back to the Jail with them. After the
    next playtest: player cards show only name, cash and turn; the
    properties panel shows compact cards without set headings; a set shines
    once when it is completed.
  - How: screen only; the engine already sends the player to jail
    (`wentToJail`, reason `goToJailTile`). The van plays before that event is
    applied to the view, like a card pause. Not for three doubles or a jail
    card (no tile to fetch from), nor with reduced motion.
  - Done: `board/Tile.tsx` draws the Jail corner as a cell (64% of the tile,
    in the corner nearest the centre) with bars in front of the prisoners'
    pieces, "Just visiting" outside with the visitors' pieces, and a label
    such as "Jail: Green in jail, Blue just visiting". Go to Jail: a plain
    light corner with a drawn masked robber holding a bag of money
    (`board/RobberIcon.tsx`) and "Straight to jail" (a first dark, taped
    look was too much for the owner).
    `board/PoliceVan.tsx` is a drawn van with depth (shaded body, lit roof
    and nose, glass, wheels, a ground shadow and a small bounce), seen from
    the side driving left or right, from the back driving up the board and
    from the front coming down, with a blinking red and blue light bar whose
    glows take turns; the prisoner's colour shows through the barred back
    window (or the windscreen); `game/policeVan.ts` works out the route and headings (tested);
    `useLocalGame` drives it a tile every 85 ms (about 4 s in all) and
    exposes `van`; the action button says "🚨 Police on the way…". The
    siren is made with Web Audio (`game/sound.ts`, no sound files) and a
    "Sound on/off" switch in the footer is saved in the browser (8.3 adds the
    other sounds). The 3.7 jail icon (`JailIcon.tsx`) is replaced by the
    cell. Checked in the browser: the van left the Jail, went past Holiday
    to Go to Jail, picked Red up, faced each way it drove, and brought Red
    back behind bars next to Green while Blue stayed visiting; the saved
    game had Red in jail; no console errors.
    Houses and hotels are simple drawn buildings (`board/BuildingIcons.tsx`),
    on the board and in the panel: a white house under a red roof, and a
    hotel as a bigger blue house with a white "H".
    Side column, from the next playtest: the player cards show only name,
    cash, "Turn" and badges (jail, holiday, jail cards); the property chips
    went. "Blue's properties" shows compact cards (a thin band of the set's
    colour, or the station's or utility's icon, and the name; a card grows
    a line only for its houses, hotel or "Mortgaged"), each set on its own
    line in board order, with no "Brown set" headings; a whole set has a
    soft gold frame and a green "+🏠" tag marks a card that can be built on
    now. When a player completes a set (`game/fullSets.ts`, tested;
    `game/useNewFullSets.ts`), its board tiles and cards shine once (a first
    version shone twice with a "Full set!" message; the owner found that not
    professional). Checked in the browser: Blue bought Scarlet Square and
    the three red tiles and cards shone once; plain cards are 33 px tall and
    grow with houses; after building a house on Ember Road its card showed
    it; no console errors.
  - Achieve: being sent to jail from the Go to Jail tile is something to watch.

**Phase done when:**
- [x] A player can collect a colour set, build up to hotels and charge hotel rent in the browser.
  *(Checked in the browser: Red built through the Manage dialog, and Blue,
  landing on Fern Gully with a hotel, paid $1,275, the hotel rent in its
  table. Signed off by the project owner after their playtest, 6 December 2026.)*

## Phase 4: Auctions and trading ✅

**Goal:** players can bid on property and trade with each other.
**Where:** `shared/src/rules/` (4.1, 4.3, 4.5), then `client/src/` (4.2, 4.4, 4.6)

**Design decisions for this phase:**
- **Auctions are not turn-based.** While the game waits at the `auction` stage,
  *every* player still in the game may act, not just the current player: this
  is the one place the "only the current player acts" rule is lifted
  (`anyPlayer` in `applyAction.ts`). The turn's own actions stay locked until
  the auction is closed.
- **The engine has no clock.** "A few seconds without a new bid" is the
  caller's job: the screen (4.2) now runs the countdown and sends
  `{ type: "closeAuction" }` when it runs out; every new `bidPlaced` event
  restarts it. Any player may send `closeAuction`. Who runs the clock online is
  an open question (SPEC.md Part 2, G): if any browser may close an auction, one
  player could close it early.
- **Bidding rules** (`AUCTION_MIN_BID` $2, `AUCTION_MIN_RAISE` $2, in
  `config.ts`; $10 until 4.2b): the first bid is at least $2, each next one at least $2 more
  than the highest; a bid can't be more than the bidder's cash (no bidding into
  debt); the highest bidder can't bid against themselves; the player who
  declined may bid too. Money moves only when the auction closes. Players can't
  build or mortgage during an auction to raise cash (Phase 5 may revisit this).
- **Waiting offers don't stop the game** (decided 7 December 2026, after
  trying 4.4; replaces 4.3's `trade` stage, built in 4.5). A sent offer waits
  while play goes on, and can be reopened later and withdrawn. Only the player
  whose turn it is sends one. Several can wait at once; one that stops being
  possible is cancelled automatically. Each shows who sent it and who must
  answer. Offers stay part of the state, so the server can send them to
  everyone and a refresh doesn't lose them.
- **Negotiating** (the owner's flow, built in 4.6). Sending closes the
  sender's window, and the offer pops up by itself for the player it is made
  to, who can accept, decline, or change what is in it and send it back. That
  can go back and forth. Closing the window answers nothing: either player can
  open the offer again until it is accepted, declined or cancelled.

- [x] **4.1 Auctions (engine)**
  - Build: when a buyer declines (and auctions are on), everyone still in the
    game can bid; minimum raise; the auction ends after a few seconds without a new
    bid; the highest bidder pays. No bids: the bank keeps it.
  - How:
    - New stage `{ type: "auction", tileIndex, highBid, highBidderId }`
      (`highBid` 0 and `highBidderId` null until the first bid). `decline` in
      `rules/buying.ts` starts it when `settings.auctions` is on; with auctions
      off it leaves the tile unsold as before.
    - Actions `bid` (`{ type: "bid", amount }`, a whole number) and
      `closeAuction`, in `rules/auction.ts` with `checkBid`, `bid`,
      `closeAuction`, `minimumBid(state)` and `pendingAuction(state)`.
      `availableActions` lists `bid` for a player who may bid at least the
      minimum, and `closeAuction` for every player still in the game.
      `AuctionActionType` is a third kind of action next to turn and tile
      actions; the action bar still shows only turn actions.
    - Events `auctionStarted`, `bidPlaced`, `auctionWon` (then a `payment` with
      the new reason `auction`) and `auctionUnsold`. Afterwards the turn goes on
      as after any declined tile: roll again after doubles, else end the turn.
    - The screen: log sentences and the view follow the new events; the action
      line says who leads. Auctions stay **off** on screen (`SCREEN_SETTINGS`
      in `useLocalGame.ts`, also forced on a saved game) until 4.2.
  - Done: `rules/auction.ts` with 34 tests in `auction.test.ts` (starting,
    who may act, minimum and raise, cash limit, no self-outbidding, bankrupt,
    network input, winning and paying, doubles, no bids, any player closing,
    repeatable). The game checker knows the four events and the `auction`
    payment, lets any player act in an auction (`randomStep`), checks bids
    against its own copy of the minimums, that winners pay exactly their bid and
    end up owning the tile, that nobody can bid against themselves or beyond
    their cash, and that the turn goes on correctly afterwards; a new game
    plays with auctions off so declining without one stays covered. It now sees
    163 auctions start and 84 won per run, 44 outbids, and 28 bids by the
    declining player. Twelve deliberate bugs (wrong price, no raise, bid over
    cash, outbidding yourself, no owner, lost extra roll, auction with auctions
    off, only the current player bidding, …) each failed both the tests and the
    checker; the lost extra roll first slipped past the checker, which now
    checks the stage after an auction. Deep run (10 rounds): no problems.
  - Achieve: tested, including no bids and bids above a player's cash.
- [x] **4.2 Auction screen**
  - Build: auction panel with the current bid, the leader, bid buttons and a countdown.
  - How:
    - `dialogs/AuctionDialog.tsx`, open while the stage is `auction` and no
      events are playing: the tile card, the highest bid and who leads, a row
      per player with quick bid buttons (+$10, +$50, +$100, and the player's
      own typed amount) enabled from `availableActions(state, player.id)`, with
      the engine's reason (`actionRejection`) when off. On one screen anyone
      can bid, so every player has their own buttons.
    - The countdown lives in `useLocalGame` (like the card pause in
      `game/pause.ts`): about 8 seconds without a new bid, restarted by each bid,
      then it sends `closeAuction`. Pausing it when a tab is hidden is for 8.x.
    - Remove `SCREEN_SETTINGS` (auctions on), check a saved game from before.
    - Sentences for the log already exist from 4.1.
  - Done: `dialogs/AuctionDialog.tsx` (over the middle of the board, like the
    Buy dialog) with `dialogs/auctionInfo.ts` (tested: the status, each
    player's quick bids with the engine's refusal reasons, the "Highest bid"
    or reason note under a player's name). Quick bids are +$10, +$50 and +$100
    on the highest bid; there is no typed amount, because 8 seconds is too
    short to type one. (4.2b below changed the bid amounts, the layout, the
    end button and the countdown to 10 s.)
    The countdown is in `useLocalGame` (`AUCTION_MS`): a timer keyed on
    the stage's highest bid and bidder, so each bid restarts it, and it asks
    the engine for `closeAuction`. `act(action, playerId)` can now act for
    another player, which the bids need. The window stays up while a bid
    plays (its buttons wait), and the action bar shows nothing during an
    auction. `SCREEN_SETTINGS` is gone, so new games have auctions on. A game
    saved under 4.1 keeps its auctions off: start a "New game" for them.
    Checked in the browser on a fresh build: declined a tile, Player 2 bid
    $50 (the leader line and the highlight changed, Player 2's own buttons
    went grey), Player 1 bid $60 4½ s later, the window was still open 5 s
    after that and gone at 9½ s; Player 1 owned the tile, paid $60, the turn
    went on; no console errors. Breaking the helpers on purpose (wrong
    amounts, ignored reasons, no leader, replay ignoring a won tile) fails
    the tests.
  - Achieve: a full auction can be played in the browser.
- [x] **4.2b Auction polish** *(added after a playtest)*
  - Build: no "don't buy": a tile that isn't bought goes to auction; a
    more attractive auction window that shows only the player in front with
    the price, with bids of 2, 10 and 100. Second playtest round: no
    "end the auction" button (only the time ends it), no "I'm bidding"
    choice of player.
  - How: engine: `AUCTION_MIN_BID` and `AUCTION_MIN_RAISE` go from $10 to $2
    (the game checker's own copy too). Screen: with auctions on, the decline
    button says "🔨 Auction it" (`actionLabel`, also the "what next" line);
    with them off it stays "Don't buy". The window is laid out in two
    columns after a picture of another game's auction the owner showed (the
    idea only: our own colours and wording): left the price and the leader
    and the countdown and the bid buttons, right the tile card.
  - Done: `dialogs/AuctionDialog.tsx` rebuilt. The tile's name with a chip in
    its colour; "Current bid" with the leader's round token, the price
    (popping in on each bid) and the last raise in green beside it; the
    countdown bar and "Closing in 7… 🔨" (`AUCTION_MS` is now 10 s); a line
    saying whose bid it is (a round token in their colour, "P1", "MT":
    `initial()`, and "Player 2's bid"): the next player in line after the
    leader, or after the player who declined before the first bid
    (`defaultBidder`); the three buttons bid for them. A small "Pass ›" hands
    the bid to the next player who can bid (`nextBidder`, screen only: no
    engine action), so one player who doesn't want to bid can't hold the
    others up; it is hidden when nobody else can bid. Three buttons show the
    new price over the raise ($112 / +$2, $120 / +$10, $210 / +$100); a
    "Player 1 bids $110" line; the tile's own `TileCard` on the right. No
    player list, no chooser of who bids and no end button: only the countdown
    closes the auction (`closeAuction` is still sent by the hook). The
    engine's reason shows under the buttons when nobody can bid. The helper
    tests (`auctionInfo.test.ts`) were rewritten; deliberate bugs in the
    screen helpers (wrong raises, ignored reasons, a bidder order that
    doesn't go round the table or allows the leader, token names) and the
    engine minimum each failed the tests (and, for the engine one, the
    checker). Checked in the browser at 1280×800 on a fresh build, with 2
    and 3 players: "🔨 Auction it" opened the window with no end button or
    chooser; +$10 by Player 2 and then +$100 by Player 1 (the bidder moved on
    by itself); in a 3-player game Pass went Player 2 → 3 → 1; the window
    closed 10 s after the last bid and the leader owned the tile for their
    bid; with no bid at all the window closed after 10 s and the tile had no
    owner; no console errors.
  - Achieve: playing a declined tile into an auction takes no extra
    decision, the time alone ends it, and the window is easy to read.
- [x] **4.3 Trading (engine)**
  - Build: an offer of properties, cash and jail cards both ways; accept,
    decline, counter-offer, cancel. Not allowed: properties in a set with buildings,
    more cash than the player has. An offer is cancelled if something in it changes.
  - How (written before building):
    - **Who and when.** The current player offers, at `awaitingRoll` or
      `awaitingEndTurn` (also from jail). Not during a buy decision, tax
      choice or auction. Anyone still in the game can be offered a trade.
    - **The offer is a stage.** `{ type: "trade", offer: { from, to, give, get },
      resume }`. `give` is what `from` hands over, `get` what they ask from
      `to`; a side is `{ cash, tiles, jailCards }` (`TradeSide`). While it is
      open nothing else is allowed, so nothing in it can change: this is how
      "cancelled if something changes" is met. `resume` is the stage the turn
      returns to however the offer ends.
    - **Answers.** `acceptTrade`, `declineTrade` and `counterTrade` are for the
      player the offer is made to (`anyPlayer` in the table, then a check says
      "Waiting for X to answer"); `cancelTrade` is for the one who made it. A
      counter swaps the roles: the answering player becomes `from`, and the
      first player must answer in turn. Accepting checks the offer again.
    - **Rules.** Something must be traded (gifts are fine); no trading with
      yourself or a bankrupt player; cash can't be more than the giver has; a
      tile must be owned by its giver, listed once, and not in a colour set with
      any house or hotel (sell the buildings first); jail cards are a count and
      the first ones held change hands.
    - **Mortgaged tiles** can be traded and stay mortgaged, with no fee: the
      new owner pays the 55% to lift it.
    - **Money.** Cash moves through `transfer(..., "trade")` as two payments
      (what `from` gives, then what they get). Trade money is not income for
      Income Tax.
    - **Events.** `tradeOffered`, `tradeCountered`, `tradeAccepted` (tiles and
      jail cards change hands), `tradeDeclined`, `tradeCancelled`.
    - **The game checker** has its own written-out rules (`tradeProblems`), tries
      random offers (also invalid ones: too much cash, tiles not owned, a built-on
      set, an empty offer, an offer to oneself) and checks payments, owners, jail
      cards, the returning stage and the screen's playback.
  - Done: `rules/trade.ts` (`checkOffer`, `offerTrade`, `acceptTrade`,
    `declineTrade`, `cancelTrade`, `counterTrade`, `pendingTrade`), five
    entries in the rule table, 40 tests in `rules/trade.test.ts`. The screen's
    playback (`eventQueue.ts`) moves owners and jail cards on `tradeAccepted`
    (jail cards drawn and used had never been tracked there: the checker
    found it), the log (`describeEvent.ts`) tells each step, and the "what
    next" line says who must answer. Existing tests that listed every
    available action now use `turnActions` or `actionsExceptTrade`. Deliberate
    bugs (no building check, no ownership check, no cash check, the asked-for
    cash not paid, the wrong stage afterwards, jail cards copied not moved,
    anyone cancelling, a counter that keeps the roles, anyone answering, an
    empty offer, an offer to oneself, trade money counted as income) each
    failed the tests and the game checker; the only mutant that survived the
    checker was removing the re-check on accepting, which can't change
    anything while the offer blocks every other action.
  - Achieve: accepting moves everything at once; invalid offers rejected; tested.
- [x] **4.4 Trade builder screen**
  - Build: pick a player, choose what to give and what to get, send the offer.
  - How (written before building):
    - **Opening it.** Every other player's card in the player panel gets a
      "⇄ Trade" button. It works when the engine lists `offerTrade` for the
      player whose turn it is (before rolling or at the end of the turn, not
      while events play); otherwise it is greyed and says when trading is
      possible. Only the current player can offer, so the dialog is always
      "the current player and someone else".
    - **The dialog** (`dialogs/TradeDialog.tsx`, helpers in
      `dialogs/tradeInfo.ts` with tests, as for the auction): a row of the
      other players to pick the partner (the one clicked is chosen; picking
      another clears what is asked for), then two columns, "Ann gives" and
      "Ann gets from Bob". Each has a cash box (with +$10, +$50, +$100 and
      Clear), a jail-card stepper (only for a player holding some) and the
      player's tiles as small cards grouped like the properties panel, each a
      toggle. A tile the engine won't allow (a built-on set) is greyed with the
      engine's own reason as its tooltip.
    - **Nothing is decided on the screen.** The offer being built is checked by
      the engine every time it changes (`actionRejection` on the `offerTrade`
      action) and its reason shows under the columns; "Send offer" stays
      greyed until there is none. The screen only keeps the draft (which tiles
      are ticked, the amounts) and words the summary: "Ann gives Mudbrook and
      $30 and gets North Station".
    - **Sending** calls `act({ type: "offerTrade", to, give, get })` and closes
      the dialog. Escape and Cancel close it without sending; a click outside
      doesn't, so a half-built offer isn't lost.
    - **After sending** the game waits for the answer screen of 4.5. Until
      then a small window names the offer and has "Withdraw offer"
      (`cancelTrade`), so a game is never stuck; 4.5 replaces it.
  - Done: `dialogs/TradeDialog.tsx`, `dialogs/tradeInfo.ts` (with 18 tests),
    `dialogs/TradePending.tsx`, a Trade button in `PlayerPanel.tsx` and the
    wiring in `GameScreen.tsx`. The dialog is sized like the board's other
    windows (the text had been tiny at first) and the Send button takes the
    player's colour. `sideText` in `describeEvent.ts` is shared with the
    window's summary. Deliberate bugs in the helpers (no engine reason, the
    Trade button always on, a partner switch that keeps what was asked for or
    clears what is given, unsorted tiles, negative cash, jail cards above
    what is held, the lock looked up on the wrong side, mortgaged tiles
    locked, a bankrupt partner listed, a summary with the sides swapped, jail
    cards ignored by "empty") each failed the tests; the only one that
    survived was dropping a filter on the player themself, which the list's
    construction already does. Checked in the browser at 1280×800 on a fresh
    build, 3 players: the buttons showed on the two other cards; the window
    opened with Send greyed and "Offer or ask for something"; ticking
    Mudbrook, North Station (mortgaged), $30 and a jail card gave "Player 1
    gives Mudbrook, $30 and a jail card and gets North Station" with Send
    working; $99999 showed the engine's "Player 1 has $1500 and can't give
    $99999" and greyed Send; switching partner cleared what was asked for;
    Escape closed it and a reopened window was empty; Send offer closed it,
    the game saved the offer as a `trade` stage and the Withdraw window
    brought it back to rolling; with a house on Mudbrook both brown tiles
    were greyed with the engine's reason; the Trade buttons greyed while
    the dice rolled; no console errors.
  - Achieve: any valid trade can be put together without mistakes.
- [x] **4.5 Offers that don't stop the game (engine)**
  - Build: sending an offer no longer pauses the turn. Several offers can wait
    at once, each answered or withdrawn later; one that stops being possible is
    cancelled.
  - How:
    - **State.** The `trade` stage and its `resume` go. `state.offers` is a
      list of `{ id, from, to, give, get }`; ids come from a counter in the
      state, so a game still replays from its seed.
    - **Sending** stays as in 4.3: the current player, at `awaitingRoll` or
      `awaitingEndTurn`. The stage doesn't change.
    - **Answering.** `acceptTrade`, `declineTrade`, `cancelTrade` and
      `counterTrade` name the offer (`offerId`) and work on anyone's turn, by
      the same people as in 4.3. Accepting waits while an auction runs, so the
      highest bidder can't trade away the money they bid.
    - **Counter-offers** replace the offer with one the other way round, even
      though its sender isn't the player whose turn it is: the one exception to
      who may send.
    - **Automatic cancelling.** After every action, each waiting offer is
      checked with `checkOffer`; one that fails (a tile changed hands or its
      set was built on, the cash or jail card is gone) is removed with a
      `tradeCancelled` event that says it was automatic. It doesn't come back
      if it becomes possible again. Mortgaging a tile doesn't cancel an offer.
    - **The screen meanwhile.** The blocking window becomes a small list of
      waiting offers with Withdraw, until 4.6. A game saved before this step
      must load or be dropped cleanly (`SAVE_VERSION`).
    - **The game checker** keeps several offers waiting, answers them at any
      point of a turn, and checks after every action that each waiting offer is
      valid by `tradeProblems` and that each cancelled one was not.
    - Update the trade section of `docs/ARCHITECTURE.md`.
  - Done: `state.offers` and `nextOfferId` replace the `trade` stage; answers
    name an offer (`actionOffers` says which are allowed);
    `cancelImpossibleOffers` runs after every action. Also fixed: an offer
    involving a player below $0 was refused even when they gave no cash.
    `panels/OffersPanel.tsx` replaced the blocking window; its Withdraw waits
    during an auction, so the screen's countdown isn't restarted. A game saved
    before this step is dropped (`SAVE_VERSION` 2). The checker has seven new
    features (withdrawn and automatic cancels, accepting on a third player's
    turn and mid-move, several waiting, turns and auctions with offers
    waiting). Sixteen deliberate bugs (nothing cancelled, accepting in an
    auction, an accepted offer left waiting, a counter keeping its id or roles,
    one offer at a time, anyone answering or cancelling, mortgaging cancelling,
    the screen keeping an answered offer, …) each failed both the tests and the
    checker. Deep run (30 rounds): no problems. Checked in the browser at
    1280×800 on a fresh build: two offers sent, the dice rolled with both
    waiting, they survived a reload, Withdraw removed one, an offer went when
    its cash was spent, an auction ran with an offer waiting, an old save went
    to the setup screen, and 6 players with 4 offers fit the side column.
  - Achieve: a turn can be played to the end with offers waiting; accepting
    still moves everything at once; no impossible offer is ever left waiting;
    tested.
- [x] **4.6 Offers screen**
  - Build: the negotiation between two players. For example, Red clicks
    "⇄ Trade" on Blue, picks what to give and get, and sends it:
    1. Red's window closes. Red can open the sent offer again, and cancel it.
    2. The offer pops up by itself for Blue, who can accept, decline, or change
       the items and send it back.
    3. A changed offer pops up by itself for Red, with the same choices, and so
       on until one of them accepts, declines or cancels.
    4. Whoever is asked can close the window to answer later, and open it again
       as long as the offer hasn't been cancelled.
  - How:
    - A list of waiting offers, each saying who sent it and who must answer, is
      where a closed offer is opened again.
    - An offer pops up once, when it is sent or sent back (`tradeOffered`,
      `tradeCountered`). It waits for events to finish playing and for a buy,
      card or auction window to close. Closing it sends no action.
    - The opened offer shows both sides, with mortgaged tiles marked as they
      are now. "Change offer" opens the builder filled with the offer, seen
      from the answering player's side, and sends `counterTrade`.
    - The engine lets an offer be declined or countered during an auction; any
      action then restarts the screen's countdown (`useLocalGame`), so either
      keep these waiting too, as 4.5's Withdraw does, or fix the timer.
    - On one screen both players share the window, so its title and buttons say
      which player they act for. Online (Phase 6) it pops up only for the
      player who must answer.
    - An open window whose offer is cancelled closes and says why.
  - Done: `dialogs/OfferDialog.tsx`, `dialogs/offerInfo.ts` (with tests), the
    builder's changing mode, Open in `panels/OffersPanel.tsx` and the pop-up in
    `GameScreen.tsx`. Offers can't be opened during an auction. Added beyond
    the notes: "Send back" waits until something is changed; the window takes
    the focus, not a button, so a stray key can't accept; and the list shows
    how offers ended (accepted, declined, cancelled by itself), which also
    covers the "says why" above. Deliberate bugs in the screen logic (popping
    up again, a draft not turned round, a counter sent as a new offer, the
    engine's reason ignored, …) each failed the tests. Checked in the browser
    at 1280×800 on a fresh build: Red sent, the window popped up for Blue,
    Space didn't roll, Blue closed it, a reload didn't pop it up, Blue opened
    it again, added $100 and sent it back, it popped up for Red, who closed,
    reopened and accepted (tiles and cash moved); decline and cancel worked; a
    changed offer sent during a buy decision popped up after Red bought; an
    open offer went with its reason when its cash was spent; during an auction
    Open was off. No console errors.
  - Achieve: in the browser, Red sends an offer, Blue closes it, opens it
    again, changes it and sends it back, and Red accepts; play can go on while
    an offer waits.

**Phase done when:**
- [x] Auctions and trades work end-to-end and are covered by tests.
  *(The owner's own check of trading as two players waits for online play,
  Phase 6.)*

## Phase 5: Debt, bankruptcy and winning · M ✅

**Goal:** games end properly with a winner.

- [x] **5.1 Debt (engine)**
  - Build: a player who can't pay goes into debt: they can only sell, mortgage
    or trade until they can pay, or declare bankruptcy.
  - How (the owner's rules):
    - A player pays what they have at once and owes the rest (`state.debts`);
      cash never goes below $0, and the screen shows cash minus what is owed.
      Whoever is owed gets the rest only when it is raised.
    - "Every player" cards charge everyone at the same time. A player who can't
      pay every other player pays them in turn order.
    - Money a debtor receives goes to their debts at once, oldest first.
    - A debtor raises money **on their own turn**: until paid they can't roll,
      buy, decline, build or end the turn, but can sell houses, mortgage and
      trade. Off their turn nothing changes for them.
    - A debtor with nothing left to sell or mortgage trades for the money or
      declares bankruptcy (5.2).
    - `rules/money.ts` (`transfer`), `rules/debt.ts` (`amountOwed`,
      `mustPayFirst`), a `debtOwed` event, and `debt` on payments of debts.
  - Done early for the screen (the rest is 5.4): debtors show below $0 with who
    they owe, and a line says to raise the money. Saved games from before this
    step are dropped.
  - Achieve: tested; the game waits for the debt to be settled.
- [x] **5.2 Bankruptcy (engine)**
  - Build: owing a player means that player gets their cash and properties;
    owing the bank means the properties go back to the bank. The player is out.
  - How (the owner's rules):
    - `declareBankruptcy`, on your own turn, not during an auction.
    - Owing another player: only once nothing is left to sell or mortgage.
      That player gets every property; mortgaged ones stay mortgaged.
    - Owing no player (nothing, or only the bank or pot): any time, even with
      property. The properties become unowned, with no houses or mortgages,
      free to be bought again. Any cash goes to the bank.
    - Jail cards are cancelled (back to their decks; since 6.3, from the
      deck's next round). The turn passes on.
    - Chosen while building, for the owner to confirm: with several players
      owed, the one owed longest gets the property; debts **to** the player
      who leaves are struck off; the last player left can't declare.
    - `rules/bankruptcy.ts`, `bankruptcyCreditor` and `canRaiseMoney` in
      `rules/debt.ts`, a `wentBankrupt` event.
  - Done early for the screen (the rest is 5.4): a "Declare bankruptcy" link
    that asks first. It isn't offered from the Buy window.
  - Until 5.3 the last player left simply keeps playing.
  - Achieve: tested for both cases.
- [x] **5.3 Winning (engine)**
  - Build: the last player left wins. There is no turn or time limit (the
    owner's decision; see [SPEC.md](SPEC.md) Part 1, sections 1 to 4).
  - How:
    - The last bankruptcy sets `status: "finished"` and `winnerId`, sends a
      `gameOver` event and cancels waiting offers. The turn doesn't pass; the
      winner is left as the current player. The winner may still owe.
    - `outOrder` records who went out; `finalPlaces` gives 1st to last.
    - `totalValue`: cash, tiles at price (half if mortgaged), buildings at
      cost, less debts.
    - `winChances`: each player's share of total value plus the rent expected
      from the others over 5 laps (an estimate; `RENT_LAPS` can be tuned).
    - `history`: one point of win chances at the start, at each turn and at
      the end, for the graph in 5.4.
    - `rules/winning.ts`. Saved games from before this step are dropped.
  - Done early for the screen (the rest is 5.4): the board and the line under
    it name the winner.
  - Achieve: tested.
- [x] **5.4 Debt and winner screens**
  - Build: the debt warning and the end screen of [SPEC.md](SPEC.md) Part 3
    and Part 1, sections 5 and 6: winner, places, money and property, win
    chance graph, the whole game log, and the buttons Play again, Change
    players and Look at the board.
  - How (the owner's decisions):
    - No pop-up and no selling shortcuts. The buttons a debt holds back are
      faded, and pressing one points at the money. Money is raised the usual
      way (the tile window, the Trade button, or bankruptcy).
    - New jail rules from a playtest (see "Rule decisions").
    - `client/src/results/`, `screens/ResultsScreen.tsx`, `blockedByDebt` in
      `game/actionLabels.ts`. Saved games from before this step are dropped.
  - Achieve: a game can be played from start to finish in the browser.
- [x] **5.5 Full game simulation**
  - Build: a test that plays random full games until someone wins.
  - How:
    - `npm run check:full` plays 100 full games (2–6 players, standard and
      house rules, with and without auctions), each from an ordinary start to
      a winner, with the checker's checks on every action. The report counts
      winners by player count and seat.
    - Their players play to win (build when they can, sell and mortgage only
      while they owe, never give up), so players leave only by running out of
      money. The wilder standard games mostly ended because someone quit, and
      without quitting many ran on past 5,000 turns.
    - The standard games (`npm run check:games`) are unchanged: they are there
      to reach every feature.
    - Chosen while building, for the owner to confirm: it takes about 3½
      minutes, so the pre-commit hook and CI don't run it. `npm test` plays
      three full games.
  - Achieve: 100 random games finish with a winner and no errors.
- [x] **5.6 Game length limit** (added 10 December, after `npm run check:full` found stalemates)
  - Build: a game ends at a turn limit and the richest player wins.
  - How:
    - Found when step 6.3's card change gave the 100 full games new dice: 2 of
      them (4 and 5 players, house rules) had no winner after 10,000 turns.
      Two players owned every tile, nearly all with hotels, each with over
      $200,000, so nobody could go broke. The rules always allowed this.
    - **200 turns for each player who started** (`TURN_LIMIT_PER_PLAYER`, so a
      game of 4 has 800), chosen while building, for the owner to confirm. In the
      100 full games, 15 reach it (4 to 6 players, whose bots rarely trade);
      before the limit the longest took 374 turns for 2 players, about 1,600
      for 4 and about 2,600 for 6. A higher number (`config.ts`) means fewer
      games cut short; check `npm run check:full`'s "at the turn limit" count.
    - `endTurn` ends the game when the turn number is at the limit: a
      `turnLimitReached` event, then `gameOver` for the richest player still in
      (`rankByWealth`: total value as on the end screen, then cash, then the
      earlier seat). Waiting trade offers are cancelled; `finalPlaces` puts
      those still in below the winner, richest first. A bankruptcy on the last
      turn that leaves two or more ends the game the same way.
    - The log says "The game reached its turn limit after N turns: the richest
      player wins", and the results page says why; its money table now shows
      what every player still in the game holds (it said "Bankrupt" for all but
      the winner, found by looking at the page in the browser). The state has no new field,
      so saved games still load (`SAVE_VERSION` stays 5).
    - The game checker has two new games that start near the limit, and checks
      the winner against its own written-out ranking, the places, that the
      limit ends the game on its turn and never earlier or later.
  - Achieve: every full game ends with a winner, also with the dice of step 6.3.

**Phase done when:**
- [x] 🎉 **Milestone: the full game can be played from start to finish on one computer.**

## Phase 6: Online multiplayer · L ✅

**Goal:** friends on different computers play one game.
**Where:** `server/src/`, plus a client online mode

- [x] **6.1 Rooms (server)**
  - Build: create a room, join by code, leave; maximum player count; kept in memory.
  - How:
    - `server/src/rooms.ts`: a `RoomStore` with `create`, `join`, `leave` and
      `get`, plain code with no Socket.IO (6.2 and 6.3 connect it to sockets).
      Rooms live in a `Map` in memory and are gone when the server restarts.
    - Codes are four letters without I, O or digits (easy to read aloud), are
      never given to a second open room, and are matched ignoring case and
      spaces. The last player out closes the room and frees its code.
    - Each room has its own `maxPlayers`, from `MIN_PLAYERS` to `MAX_PLAYERS`.
    - A seat has an id made by the server, a name (trimmed, at most
      `MAX_NAME_LENGTH`, unique in the room ignoring case) and the first colour
      nobody in the room has. `PLAYER_COLORS` moved to `shared/src/config.ts`
      so local setup and rooms share one list.
    - The room's creator is its host (`hostId`); when the host leaves, the
      longest-seated player takes over (ready for 6.7).
    - A refused request throws a `RoomError` with a `reason` (`not-found`,
      `full`, `name-taken`, …) and a message for the player.
    - The server now has tests (`vitest`, run by `npm test`).
  - Achieve: tests for joining, a full room and leaving.
- [x] **6.1b Room kinds, starting and watchers (server)** (added 10 December, SPEC.md Part 2, C2)
  - Build: a room is **public** (listed in the lobby, anyone can join) or
    **private** (not listed; found only by link or code). The host starts the
    game, and after that nobody can join. Anyone who can see a room can watch;
    watchers see the game and send no moves. The room tells the host's settings.
  - How: 6.2's protocol has no `watch` message, no public/private choice in
    `room:create` and no room list; this step adds `room:watch`, `rooms:list`
    and the flag. The screen's viewer (`me`, 6.4) is null for one screen,
    meaning every player; a watcher needs a viewer that acts as nobody, so no
    buttons appear. Private codes are longer than public ones (proposed: 6
    characters) and wrong guesses are limited per connection. A started public room stays listed
    as "in progress, watch" (proposed). Still plain code with no Socket.IO, in
    `server/src/rooms.ts`.
    - **Built:** `Room.visibility` is `"public"` or `"private"`, chosen in
      `room:create` (`server/src/rooms.ts`). Codes are 4 letters for a public
      room and 6 for a private one (`ROOM_CODE_LENGTHS`; 24⁶ is about 190
      million). `rooms:list` gives the public rooms as `RoomListing`s, those
      taking players first, then started ones (to watch). `room:watch` gives
      the room and its game so far (`Watching`: the start and the moves, or
      null); the watcher joins the Socket.IO room, so it gets every update
      and move, but has no seat, so its moves are refused (`not-in-room`).
      `room:leave` also stops watching; a watcher must stop before taking a
      seat (`already-in-room`). When the last player leaves, the watchers get
      `room:closed`.
    - **Guess limit:** `GuessLimit`, one per connection: after 10 wrong codes
      (`not-found`, from joining or watching) in a minute, every code is
      refused with `too-many-guesses`, right or wrong, without looking it up.
      A full room or a taken name is a right code and doesn't count. A new
      connection starts a new count; rate limits on all messages are 6.9.
    - **Client:** the `?online` page asks public or private (private first).
      Watching on the screen (a viewer that acts as nobody), the room list and
      "game already started, watch?" are left for Phase 7 (7.2, 7.6).
  - Achieve: tests for listing public rooms only, a private room found only by
    its code, joining refused after the start, a watcher who can't move, and
    the guess limit. ✓ (54 room and 14 socket tests; checked in a browser: a
    public room made on the `?online` page appears in the room list.)
- [x] **6.2 Message types**
  - Build: typed Socket.IO events for rooms and game moves in `shared/src/protocol.ts`.
  - How:
    - Follows SPEC.md Part 2, C, not issue #43's first plan: the server passes
      moves, so no message carries a game state and no "public state" type is
      needed. The old `game:state` (the whole state, secrets included) and the
      unused `error` message are gone.
    - Browsers send `room:create`, `room:join`, `room:leave`, `game:start`
      (host) and `game:move`; each takes a reply callback answered with a
      `Reply`: `{ ok: true, … }` or `{ ok: false, error: { code, message } }`.
    - The server sends `room:updated` (the `Room`), `game:started` (seats,
      settings and seed for `createGame`) and `game:move` (`seq`, `playerId`
      from the connection, `action`, `random` below `MOVE_RANDOM_LIMIT`).
    - `Seat`, `Room` and `RoomErrorReason` moved from `server/src/rooms.ts` to
      `shared/`, so the browser can use them; `ErrorCode` adds the request
      errors (`bad-message`, `not-in-room`, `not-host`, `game-started`, …).
    - Type tests in `server/` and `client/` check, with `@ts-expect-error`,
      that a misspelled message, a missing field, a wrong action or a sender
      in the message don't compile; `npm run typecheck` runs them. Nothing is
      wired to sockets yet beyond `ping` (6.3).
  - Achieve: client and server can't send each other wrong messages without a type error.
- [x] **6.2b Cards are picked when drawn (engine)** (added 10 December, decided by the owner)
  - Build: no shuffled deck in the state. A card is picked at the moment it is
    drawn, from the cards of that deck not yet drawn; when all are drawn, start
    again. A jail card a player holds can't be drawn; once used it counts as
    drawn. One-screen play uses the same rule, picking from the game's seed.
  - How:
    - `drawCard` picks a card with the game's generator from `state.decks[deck]`,
      the cards not yet drawn this round (lowest first). When none are left,
      the next draw starts a new round with every card except a jail card a
      player holds (`freshDeck` in `cards.ts`). A used or cancelled jail card
      counts as drawn, so it is back from the next round. `createGame` no
      longer shuffles, so the same seed gives a different game than before.
    - The state's shape is unchanged (`decks` now holds the cards left), so
      `SAVE_VERSION` stays 5: an old saved deck is read as the cards left.
    - The game checker follows each deck draw by draw (`checkDraws`), requires
      each deck to be distinct card ids without a held jail card, and requires
      new rounds, with and without a held jail card, in its random games.
  - Achieve: no browser can know the next card; a game still replays exactly
    from its seed; `npm run check:pr` passes.
- [x] **6.3 Server passes moves** (see SPEC.md Part 2, C)
  - Build: a browser sends a move; the server adds who sent it (from the
    connection), its order number and a fresh random value, and sends it to
    everyone in the room, including the sender. Every browser applies the moves
    in order with `applyAction`. The server never runs the rules.
  - How: dice come from the move's random value (proposed), and a card is picked
    when it is drawn instead of from a shuffled deck (done in 6.2b), so no
    browser can predict either.
    - **Dice:** `applyMove(state, move)` (`shared/src/online.ts`) seeds the
      game's generator from the move's `random`, then calls `applyAction` with
      the move's sender. The dice and cards a move needs come from a number
      nobody knew before the server sent it, so `rng` predicts nothing online
      and no part of the state is secret. One-screen play keeps its seed.
    - **Server:** `server/src/connections.ts` answers each message with the
      `RoomStore`. A connection's seat is remembered on the socket, so a move's
      sender never comes from the message. `start` (host only, at least two
      players, settings checked with `isSettingsChange` and `gameStartProblem`
      so no browser gets a game it can't create) sends `game:started` with a
      `crypto.randomUUID()` seed; nobody can join after that. `move` checks
      only the action's shape (`isGameAction`), numbers it, adds
      `crypto.randomInt` below 2³² and sends it to everyone in the room.
      The room keeps the start and every move for rejoining (6.5).
    - Until 6.5, a dropped connection gives up its seat; during a game its
      moves are then refused, and the game waits for that player. This is
      for now only: SPEC.md Part 2, C2 says a lost connection keeps its seat
      for 30 s (with +1 minute), which 6.5 and 6.6 build.
    - Not done here: who runs the auction countdown online (SPEC.md Part 2,
      G1; any browser may still send `closeAuction`), and the turn timer (6.6).
    - Issue #44 still describes the old plan (the server runs the game and
      hides `rng` and `decks`); this follows SPEC.md instead.
  - Achieve: all browsers show the same game after every move (an automatic
    test); a move by the wrong player or at the wrong time is rejected by every
    browser and changes nothing.
- [x] **6.4 Client online mode**
  - Build: a `useOnlineGame` hook that works like `useLocalGame`, so the game
    screens need no changes. Online, a trade offer also shows live who is
    looking at it.
  - How:
    - **Part 1, which player am I:** the game gives the screen `me`
      (`client/src/game/viewer.ts`): null on one screen, where the screen
      plays every player as before, and one seat online. `actsAs(me, player)`
      decides whose buttons show: the turn buttons, Buy, trading and the tile
      buttons only on my turn (others see "Waiting for …"); in an auction I
      bid only as myself, without "Pass"; an offer pops up only for the
      player it is made to, who alone sees Accept, Change and Decline, and
      only its sender sees cancel and Withdraw. The engine still decides what
      is allowed. Local play is unchanged.
    - **Part 2, the online game:** the playback moved out of `useLocalGame`
      into `usePlayback`, which plays moves one after another, so moves can
      arrive while one is still playing. `useOnlineGame` gives the game
      screen the same `GamePlaying` as the local game, with `me` set: it
      starts the game from `game:started`, applies each `game:move` in order
      (`receiveMove`: a missing or repeated move stops the game with a
      message) and sends this player's moves (the rules are asked first, to
      explain a refusal at once). Online there is no seed and no "Play
      again". The host's browser closes auctions when the countdown ends
      (SPEC.md Part 2, G1 is still open). `?online` opens a plain page to
      create or join a room and wait for the host (until Phase 7); the setup
      screen links to it. Refreshing loses the seat until 6.5.
    - **Part 3, the live offer:** a browser tells the others which offer it
      has open (`offer:looking`, not a move: the server passes it on to the
      rest of the room and keeps nothing). The sender's waiting-offers list
      then says "👀 Bob is looking at it" instead of "Bob to answer".
    - Checked in two browsers: sending, the pop-up for the receiver only,
      closing and opening again, the look shown and cleared, and accepting.
      The owner's own check of trading in two browsers is still to do (Phase
      6 "done when").
  - Achieve: the same screens work for local and online games.
- [x] **6.5 Reconnect**
  - Build: a secret token saved in the browser; a refresh or a lost connection
    brings you back to your seat and the browser replays the room's list of
    moves. Each browser also keeps its room's moves: after a server restart,
    players reconnect with the room code, one browser sends the moves back and
    the others check they match; if they don't, the game ends. Pages with
    another game version are asked to reload.
  - How:
    - **Token:** creating or joining a room gives the seat a secret token
      (`Joined.token`, 24 random bytes), which only its player gets. The tab
      keeps it with the room and every move (`client/src/game/onlineSession.ts`,
      in `sessionStorage`: each tab is its own player, a refresh keeps it,
      closing the tab forgets it). `room:rejoin` with the token gives the seat
      back and the game so far, which the tab replays at once (`replay`, no
      animation, the log rebuilt); moves arriving meanwhile wait and follow.
    - **A lost connection keeps the seat:** the room lists it in `away` (the
      waiting screen shows "connection lost"). Before the start a seat away
      30 s is given up (`SEAT_GRACE_MS`); during the game it is kept, since
      the clock that removes a player is 6.6. A started room with nobody
      connected for 10 minutes closes (`EMPTY_ROOM_MS`). A second tab with
      the same token takes the seat; the first is told (`seat:replaced`).
    - **Server restart:** `room:rejoin` then says `not-found` (or, if another
      browser came back first, doesn't know the token), and the tab sends its
      copy with `room:restore`. The first copy opens the room again (same
      code, seats, host and game; the others away). Each later copy must
      start the same way and agree with the room's moves as far as both go;
      a longer one adds the missing moves, which go to everyone. Copies that
      differ end the game for everyone (`moves-differ`, `room:closed`).
      **Open:** the server can't check moves (no rules, and it has forgotten
      its random values), so a browser could send made-up moves when it is
      first back. Signing each move with a key the server keeps across
      restarts (an environment variable) would stop that; proposed for 6.9.
      A clean shutdown (a release) now reconnects too.
    - **Version:** `scripts/gameVersion.ts` hashes `shared/src` (rules and
      messages, without tests); `vite build` and the server's `tsup` build
      put it in. A page whose version differs from the server's is refused
      when connecting and shows "A new version is out" with Reload.
      Development builds (`npm run dev`, `tsx`) use `dev` and are never
      refused.
  - Achieve: refreshing mid-game puts you back in the game, and so does a
    server restart. ✓ Socket tests: back after a dropped connection with the
    same game, a second tab, a seat given up before the start, an empty room
    closing, the version check, a restart with three browsers (one missing
    the last move) playing on, and copies that differ. Checked in two
    browser tabs on a built page: a refresh, then killing and restarting the
    server, both tabs showing the same money after more moves.
- [x] **6.6 Leaving, the clock and the connection icon** (changed 10 December, SPEC.md Part 2, C2)
  - Build: the server keeps the timers and sends leave, kick and timeout as
    ordinary moves (new engine actions, with labels and `WAITS_FOR_DEBT`
    decided). These come from the server, not from a player's connection, so
    `Move.playerId` (6.2) must be able to say "the server". Not playing on your own turn is capped at 90 s in total. A lost
    connection gets 30 s; another player may add 1 minute (once per turn, never
    past the 90 s, not after 30 s idle). A removed player's property goes back
    to the bank. A player card shows a connection-lost icon with the countdown.
  - How:
    - **Decided by the owner (10 December):** the server **follows the
      game**: the store applies every move to its own copy (`followed`),
      only to know whom the game waits for. It never refuses or changes a
      move because of it. It also closes auctions (SPEC.md Part 2, G1): the
      host's browser no longer does, and a player's `closeAuction` is refused
      (`server-only`).
    - **Engine:** `{ type: "removePlayer", playerId, reason }` with reasons
      `left`, `disconnected`, `idle` (6.7 adds `kicked`), allowed only from
      `SERVER_ID` (a reserved id no player may have), at any stage, never
      held back by a debt (so not in `WAITS_FOR_DEBT`). The server may also
      send `closeAuction`. As a bankruptcy to the bank: cash and property go
      back to the bank, debts from and to the player are struck off, offers
      are cancelled. A bid of theirs is withdrawn; on their own turn an
      auction of their tile ends (the highest bidder buys) and the turn
      passes. Event `playerRemoved`; `Player.removed` says why
      (`SAVE_VERSION` 6). The game checker has "online" games where the
      server removes players and closes auctions.
    - **Clock** (`server/src/clock.ts`, plain code): while the game waits for
      a player (their turn, not an auction), 90 s without an allowed move of
      theirs removes them (`idle`). A lost connection gives 30 s
      (`disconnected`); another player may add 1 minute (`clock:extend`),
      once a turn, if they had been idle under 30 s; back again, 30 s to
      move; never past the 90 s. **Proposed:** an allowed move starts the
      count again, so a slow but active turn isn't cut off. A player away
      when their turn starts counts as just lost. Off their turn nothing
      happens until it is (SPEC.md C2 "Open", as proposed). An auction ends
      11 s after it opens or the last bid (10 s shown, plus 1 s for the bid
      to be shown everywhere). The server tells the room the clock
      (`room:clock`) after every change.
    - **Leave game** during a game: the server sends `removePlayer` with
      `left` at once, then frees the seat.
    - **Screen:** a player whose connection is lost (`Room.away`) has a
      dimmed card with a crossed-out wifi icon (label and tooltip "Ana has
      lost the connection"); on their turn "Removed in 27 s unless back",
      and "+1 minute" for the other players while it is offered. A removed
      player's badge says why ("Left the game", "Removed · didn't come back",
      "Removed · didn't play"), and so does the log.
  - Achieve: one idle or disconnected player can't stall the game; the
    examples in C2 are tests. ✓ `server/src/clock.test.ts` has the C2
    examples; socket tests remove an idle player, a player not back in time,
    one who leaves, give the extra minute once, and let a player back in
    time play on. Checked in three browser tabs: a tab closed on its turn
    showed the icon, countdown and "+1 minute" to the others, and the player
    was removed when the time ran out.
- [x] **6.7 Kick vote and host** (changed 10 December)
  - Build: after 30 s without a move the others see Kick; the player goes if
    all the others agree (a move in the list, a new engine action). The host
    role passes on when the host leaves (done in 6.1). The host starts the game.
  - How, as built:
    - **Engine:** `GameState.kick` (`{ playerId, turn, votes }`, so the
      `SAVE_VERSION` is 7). `openKick { playerId }` is a server move (like
      `removePlayer`: a player can't send it); `voteKick` is any other player's
      move, once, while the vote is open. After every action the engine
      settles the vote: when every other player still in the game has voted,
      the player is removed with the new reason `kicked`; votes of players
      who have gone stop counting; the player's own move ends it (event
      `kickClosed`). Events `kickOpened` and `kickVoted` (with the count).
      The server can't send `removePlayer` with the reason `kicked`.
    - **Server:** the turn clock names `openKick` 30 s after the wait began, for
      a player who stayed connected the whole time (one who lost the
      connection has the shorter wait of 6.6). When the host is taken out of
      the game, `rehost` hands the role to the next seat still in it.
    - **Screen:** the player's card shows "Hasn't played for a while · 1 of 3
      agree" with a **Kick** button for each other player (the player on the
      spot sees "play to stop it").
  - Achieve: a room always has a host while players are in it; a vote that
    isn't unanimous removes nobody. ✓ `shared/src/rules/kick.test.ts` and the
    game checker (the games "6 players · kicks · online") cover the vote, and
    socket tests the whole path.
- [x] **6.8 Chat**
  - Build: room chat with a length limit.
  - How, as built: chat is not a move and not part of the game, so the
    server relays it directly (`chat:send` → `chat:message` to the room).
    - The sender and name come from the connection's seat, never from the
      message. Players only; a watcher reads (`chat:history` on arrival).
    - The server cleans the text (line breaks and control characters become
      spaces, spaces squeezed, trimmed) and refuses what isn't text, is empty
      or is over `MAX_CHAT_LENGTH` (200). It keeps the latest `CHAT_HISTORY`
      (50) per room, in memory only, and sends them to a player or watcher
      who arrives or comes back; a restarted server has none, so the tab
      keeps what it had. A rate limit on messages comes with 6.9.
    - **Voice** (added at the owner's request): `chat:voice { audio, mime, ms }`.
      The server takes WebM, Ogg or MP4 audio of at most `MAX_VOICE_BYTES`
      (400 KB) and `MAX_VOICE_MS` (30 s), checking the kind against the first
      bytes of the file (`server/src/voice.ts`); it never decodes it. Only the
      latest `VOICE_HISTORY` (10) keep their sound for newcomers; older ones
      stay in the list as "no longer available".
    - **Screen:** `ChatPanel` in a column to the left of the board (also in
      the waiting room); text is shown as plain text, never as markup. A
      microphone button records (Send or Cancel, stops itself at 30 s);
      received voice messages play with an audio control, only when the player
      presses play (from 18 to 24 December 2026 they played by themselves; the
      owner took that out). One voice at a time (`voicePlayer.ts`): starting
      one pauses any other, and recording pauses them all. The page records at
      48 kbit/s: at a browser's own 128 a full 30 s was over 400 KB, and the
      server dropped it.
  - Achieve: messages reach everyone in the room. ✓ socket tests: players
    and watchers get each message, newcomers get the history, a watcher or
    stranger can't send, bad text is refused, bad recordings are refused;
    checked in two real tabs, with a (fake) microphone for the voice.
- [x] **6.9 Safety**
  - Build: the server checks the shape, size and rate of every incoming
    message and cleans up names (a non-text name or room code must be refused,
    not crash); it never checks the rules. Browsers check the rules and reject
    a move by the wrong player or at the wrong time. Rooms nobody is in expire.
  - How, as built:
    - **Rate and size** (`server/src/limits.ts`): every incoming message passes
      one check first (Socket.IO `socket.use`). Each kind of message has a
      bucket (a burst, then a steady rate: moves 30 then 10 a second, chat
      5 then one every 2 s, a voice message 2 then one every 10 s, creating a
      room 3 then one every 20 s, and so on; unknown messages share one small
      bucket) and a limit on the size of its arguments. A refused message is
      answered `too-fast` or `bad-message` and does nothing; 100 refusals in
      10 s disconnect the connection. Binary is allowed only in a voice
      message. Socket.IO's own buffer limit is 5 MB.
    - **Shape:** every handler already checked its arguments; a test now
      throws every kind of garbage (wrong types, huge, deeply nested,
      `__proto__`, binary) at every message, with a seat, as a watcher and as
      a stranger, and sees only refusals, no `server-error`, and no change to
      any game or room.
    - **Names and chat** (`server/src/text.ts`): names are normalized (NFC),
      lose control, invisible and direction-changing characters, have spaces
      squeezed, and must be non-empty and at most 20 characters (counted as
      seen, not as halves of an emoji), so a name can't hide in another. Chat
      loses direction overrides and zero-width characters (emoji joiners stay).
    - **Rooms:** at most `MAX_ROOMS` (1000) at once (`server-busy`); rooms
      nobody is in already expire (an unstarted room when its last seat is
      given up after 30 s, a started one after 10 minutes with every player
      away).
    - **Signing** (`server/src/signing.ts`; settles the open question of 6.5):
      with the secret `MOVE_KEY`, the server signs the start of each game and
      every move (bound to the room and the game's seed, over the move in a
      fixed key order) and derives each seat's token from the key. A
      restore after a restart is accepted only if the start, every move and
      the token verify (`bad-copy` otherwise), so a browser can't invent,
      change or splice moves, and a watcher, who has every signed move, can't
      take a player's seat. A browser can still hold back the end of its copy
      (a longer copy then wins). Without the key (development) nothing is
      signed and copies are trusted as in 6.5; the server warns at start.
    - **Browsers decide the rules** as since 6.2: a move by the wrong player
      or at the wrong time is refused by every browser; the server only
      relays. The sender is always the connection's seat.
  - Achieve: actions faked from the browser dev tools change nothing. ✓ socket
    tests send every kind of fake move (out of turn, impossible, in another
    player's name, the server's own moves) and every browser's game is
    unchanged; flooding is refused and cut off; forged copies are refused after
    a restart; checked after a real restart with the key set in two tabs.

**Phase done when:** *(Phase marked done by the owner on 10 December with CI green; these three hand checks are still to do.)*
- [ ] 4 players on at least 2 devices play a full game together.
- [ ] The owner checks trading with two players in two browsers: send, the
  pop-up for the other player, close and reopen, change and send back, accept,
  decline and cancel. *(Left from Phase 4: with one shared screen the owner
  can't try it as two players.)*
- [ ] Refreshing mid-game works, and faked actions are rejected.

## Phase 7: Lobby and room screens · M ✅

**Goal:** a friend opens a link and is in the game.

- [x] **7.1 Page routing**
  - Build: `/` for the home page and `/room/:code` for a room.
  - How, as built: `parseRoute` in `client/src/route.ts` reads the address
    (a code is 4 to 8 letters, any case; anything else is the home page);
    `useRoute` follows the Back button and `goTo`; no library, two pages need
    none. `App.tsx` plays online for a room link or `?online`, else the
    one-screen game (7.2 builds the real home page). `useOnlineGame` keeps the
    address on the seat with `replaceState` (the room's link while in a room,
    `/?online` after leaving), so Back never leaves an address that doesn't
    match the screen. The lobby gets the code from the link
    (`invitedTo`). The page server must send `index.html` for `/room/*`:
    Vite's dev server and preview do; the production host must too (9.1, 9.3).
  - Achieve: ✓ room links can be opened directly and shared: tests for the
    address rules and the lobby; checked in two real browser tabs (open a link,
    create, refresh, join from the link, leave) with no console errors.
- [x] **7.2 Home page**
  - Build: nickname box, Play button, Create room (public or private, with the
    most players it takes), and the list of public rooms to join or watch.
  - How, as built: `/` is the online home page (`screens/HomeScreen.tsx`); the
    one-screen game moved to `/local` (the setup screen links to `/`, the home
    page to `/local`, and `/?seed=…` still means the local game). The name is
    kept in the browser (`boardgame.nickname`). **Play** takes the first listed
    room that is not started and not full (`pickRoomToJoin`), else makes a
    public room for 4. The list is asked with `rooms:list` on arrival and every
    5 s (`useRoomList`; the server allows one request every 2 s). Watching:
    `room:watch` replays the game so far and then every move, like a player,
    with the viewer `NOBODY` (`viewer.ts`) so `actsAs` is false for every
    button; the chat shows read-only; a lost connection ends watching (the
    server forgets watchers; nothing is kept to come back to). The waiting room
    says "You are watching" and offers "Stop watching". "Game already started,
    watch?" on a refused join stays for 7.6.
    The lobby pages (`LobbyPage.tsx`: home, waiting room, "new version") are a
    card on the plain page, not inside the board. In the game the board is as
    large as fits (`--stage`: 96% of the height up to 1400 px, or the width
    less the columns) and centred.
  - Achieve: ✓ a room can be created in one click (name, Create a room);
    tests for the address rules, quick play's choice, the list's Join, Full
    and Watch buttons, the nickname and the watcher's viewer (each broken on
    purpose); checked in four real browser tabs (create, join from the list,
    watch, start, quick play, `/local`) with no console errors;
    `check:browser` now opens `/local`.
- [x] **7.3 Room waiting screen**
  - Build: player list, colour picker, Start button for the host.
  - How, as built: the list and the Start button came with 7.2. The new
    message `seat:color` (`{ color }`, reply only) is handled by
    `RoomStore.setColor`: the colour must be one of `PLAYER_COLORS`
    (`bad-message`), not held by another seat (new error `color-taken`) and
    the game not started (`game-started`); then everyone gets `room:updated`,
    and `game:start` uses the seats as they are. Rate limit: 5 at once, then
    1 a second. `ColorPicker.tsx` draws the swatches for the waiting room
    and the new game screen alike. A watcher gets no picker.
  - Achieve: ✓ everyone sees players join and leave, and colours change, as
    it happens: tests for the store (own seat, free again after a change,
    taken, made-up, wrong time) and over real sockets, and for the page's
    swatches (each broken on purpose and caught); checked in two real browsers
    (create, join from the link, pick colours both ways, start) with no
    console errors.
- [x] **7.4 Room settings**
  - Build: the host changes the settings marked *setting* in the rule table below.
  - How, as built:
    - **The room keeps its house rules** (`Room.settings`, a `RoomRules`:
      the `GameSettings` without `maxPlayers`, which the room already keeps
      as `Room.maxPlayers`). They start as the defaults.
    - **New message `room:settings`** (`{ settings }`, a change to one or
      more), handled by `RoomStore.changeSettings`: host only (`not-host`),
      before the start (`game-started`), known settings of the right type
      (`bad-message`), and values the host may choose
      (`onlineSettingsProblem` in `shared/src/online.ts`, else
      `bad-settings`). The size may not drop below the seats taken. A refused
      change changes nothing. Everyone then gets `room:updated`. Rate limit: 5
      at once, then 1 a second.
    - **Starting cash online is one of `STARTING_CASH_CHOICES`** ($500,
      $1,000, $1,500, $2,000 or $3,000; `config.ts`), as the owner chose on
      11 December. A one-screen game may still use any amount above 0.
    - **`game:start` no longer carries settings:** the game starts with the
      room's, exactly as everyone saw them. A copy restored after a restart
      (6.5) is checked against the same choices and gives the room back its
      settings.
    - **Screen:** the waiting room shows "House rules" (`RoomSettings.tsx`):
      starting cash, players, auctions, double rent on a full set, the
      Holiday pot and rent in jail. The host changes them; everyone else
      sees the same controls, shut, with "The host chooses these."
    - The game length limit (5.6) is a constant, not a setting, so it isn't
      here.
  - Achieve: ✓ the game uses the chosen settings: store tests (defaults,
    changes, the join cap following the size, each refusal changing nothing,
    host only, before the start, a restored room keeping them), a socket test
    (everyone sees the change, and the game starts with it everywhere), the
    engine's check of the choices, and screen tests (controls shut for all
    but the host, each change sent, no size below the seats). Each was broken
    on purpose and caught. Checked in two real browsers: the host changed
    cash, players, auctions and the Holiday pot, the other tab saw each
    change shut, and both started with $2,500, with no console errors.
- [x] **7.5 Invite link**
  - Build: copy-link button and room code.
  - How, as built:
    - **Waiting room:** under the room code, the invite link
      (`inviteLink` in `route.ts`: the page's own origin + `/room/CODE`) in a
      box that selects itself, and **Copy link** (`InviteLink.tsx`). The
      button says "✓ Copied" for 2.5 s and a line below says so (read out by
      screen readers). Players and watchers alike see it.
    - **Copying** (`game/copyText.ts`): the Clipboard API, which exists only
      on https and localhost; without it (http on the local network) or if
      it refuses, the old `execCommand("copy")` on a hidden box; if both
      fail, "Couldn't copy here: select the link and copy it".
    - **The invite page** (`InviteScreen.tsx`): a room link opened without a
      seat in that room no longer shows the whole home page with the code
      filled in, but only "You're invited to room …", a nickname (the one
      this browser used last) and **Join**. As SPEC.md Part 2 C2 says, nobody
      can join once the game has started, but anyone with the link can watch:
      the page offers "watch it". A link back to the home page. A tab coming
      back to its own seat says only "Getting back to your game…"; a tab
      with a seat in another room goes back to that room, not the invite.
    - The nickname box is shared with the home page (`useNickname.ts`).
  - Achieve: ✓ a friend joins from the link alone: tests for the link, the
    three ways copying can go, the invite page and the waiting room's link
    (each broken on purpose and caught). Checked in real browsers, each with
    its own profile: the host copied the link (clipboard read back), a second
    browser opened only that link, typed a name and joined; after the start a
    third opened it, was told the game had started, and watched. Also seen:
    the "couldn't copy" line with both ways of copying turned off. No console
    errors.
- [x] **7.6 Error screens**
  - Build: room not found, room full, game already started (offer to watch),
    removed from the game, server down.
  - How, as built:
    - **Which errors get a screen** (`game/problems.ts`, pure): a refused
      join or watch with `not-found`, `full` or `game-started` (the hook now
      keeps the error code, not only the message). Errors fixed in the form
      (`name-taken`, `bad-name`, `too-many-guesses`, `server-busy`) stay a
      line under it. Being let go from a room (`room:closed`,
      `seat:replaced`, a seat or room gone when coming back, a watcher's
      lost connection) is a screen too, with the reason.
    - **The screens** (`ErrorScreens.tsx`): a title, what happened and the
      ways on. "Room not found": home. "Room … is full" and "The game has
      already started": **Watch the game** or home. "Go to the home page"
      clears the problem and the address.
    - **Server down:** a failed connection (`connect_error`, other than an
      old version, which keeps its own screen) or none after 8 s
      (`SERVER_DOWN_AFTER_MS`; 9.1 made it 2 minutes, after a "waking up" note) shows "Can't reach the game server" with
      **Try again** (and a link to play on one screen). While the page is
      still making its first connection nothing is shown. Once connected the
      page carries on.
    - **Connection lost in a room or a game:** a banner over the waiting
      room and the game ("Your seat is kept; reconnecting…", **Try now**)
      instead of an error line. A game out of step with the server (moves
      out of order) shows a banner with **Reload**, which replays it.
    - **Removed from the game:** the removed player's own screen (never on
      one screen or for a watcher, nor once the game is over;
      `removalToShow`) shows "You're out of the game" with why (left, not
      back in time, didn't play, voted out), and **Keep watching** or
      **Leave the room** (no "are you sure").
    - **A crash** anywhere in the page shows "Something went wrong" with
      **Reload** (`CrashGuard`, a React error boundary), never a blank page.
  - Achieve: ✓ no blank or broken screens: tests for which refusals get a
    screen, what each screen says and offers (Watch watches the named room),
    the banner, the removal notice and the crash page, each broken on
    purpose and caught. Checked in a real browser (built page and server,
    no console errors): a link to a room that doesn't exist; a full 2-seat
    room, then watching it; a started game, then watching it; a player voted
    out after 30 s idle, told why, then watching on; the server stopped (the
    game's banner, a fresh page's "Can't reach" screen) and started again
    (both carried on).

**Phase done when:**
- [x] A friend opens the link, enters a name and joins; the host starts the game.
  (Checked in 7.5 with separate browsers; and again in 7.6.)

## Phase 8: Polish · M

**Goal:** the game looks and feels finished.

- [x] **8.0 Player tokens and tile icons** *(added 10 December, the owner asked for nicer, standard icons before Phase 7)*
  - Build: each player's colour dot becomes a round token (coloured rim, 3D
    icon: dog, cat, car, ship, plane, rocket, crown, fox); the special tiles
    get icons instead of emoji (Start flags, Holiday umbrella, train, bolt,
    water drop, receipt, ring, question mark, money bag). The icons are
    Fluent Emoji by Microsoft (MIT licence, notice in
    `client/src/assets/icons/LICENSE.md`): standard icons, not taken from any
    board game. An earlier hand-drawn set was dropped as too plain.
  - How, as built: the token follows the player's colour (`tokenNameFor` in
    `client/src/board/PlayerToken.tsx`), so nothing changes in the game state
    or the saved game. Tile icons are in `TileIcons.tsx` (`TileGlyph`);
    `tileIcon()` stays for plain text. Tokens replace the dots on the board,
    player cards, setup, auction, trade, offers, turn line and results. To
    change a token or icon, swap the `.svg` file and its import. Colour
    swatches on the setup screen stay plain colours.
  - Achieve: ✓ tests for tokens and icons (a broken `tokenNameFor` fails
    them); checked in a real browser with no console errors; `check:browser`
    passes.
- [ ] **8.1 Name and branding**
  - Build: final game name, logo, colours and board theme; replace "Board Game".
  - So far (26 December 2026): the name is **Spinit**, from one place (`client/src/name.ts`).
    Left: the logo and the icon.
  - Achieve: our own look, nothing copied from other games.
- [x] **8.2 Animations**
  - Build: money changes, buying, cards, building.
  - How, as built: screen only. `client/src/game/effects.ts` (pure, tested)
    says what each event looks like: money in flight for every `payment`, and
    a tile effect for buying (also at auction, by trade or from a bankrupt
    player), building, selling, mortgaging, paying off and drawing a card.
    `usePlayback` holds each effect for 1.2 s without pausing the game, so
    local and online games both have them and nothing replays after a
    refresh. `game/MoneyLayer.tsx` flies the money between the elements
    marked `data-money` (each player's cash, the title for the bank, the
    Holiday tile for the pot). The tile layers and the building that drops in
    are CSS in `client/src/effects.css`, kept apart from `styles.css` while
    8.4 changes that file. With reduced motion no money flies and a tile gets
    a still outline.
    The flying money was taken out on 18 December 2026 (the owner: it draws
    the eye away from the game): a payment only shows "+$200" beside the
    player's cash for a moment, without moving.
    Lying still the dice are flat, showing only the top; while they roll they
    are CSS cubes (`game/Dice.tsx`). Each turns its own random way for its
    own random time, 1 to 3 s, never both the same way (`game/diceTumble.ts`),
    and slows onto the number. (8.7 replaced this movement with real rolls.)
  - Achieve: ✓ tests for every effect and for the board (both fail when the
    rule is broken); checked in a real browser mid-animation, with no console
    errors; `check:pr` passes.
- [x] **8.3 Sound**
  - Build: dice, money and turn sounds, with a mute button.
  - How (as built): every sound is made in the browser, so there are no sound
    files. `game/sounds.ts` says what each one is made of and which event makes
    it (`soundOf`); `game/sound.ts` plays them. Each die knocks when it
    touches the table (`hits` and `drops` in `diceTumble.ts`), and a piece is
    heard on every tile. Also heard: money in and out, a debt, a purchase,
    building, a card, an auction (its start, the bids, the last 3 seconds and
    the hammer), an offer, its answer, going to jail and leaving it, a player
    out, and the winning tune. Online, your own turn, money and offers are
    heard and other players' are not. Events of one moment are heard one after
    another (`Spacing`). The Sound on/off button from 3.8 is the mute button:
    off now stops what is playing too, and on plays a sound.
  - Achieve: ✓ tests for which screen hears what, the timing of the dice and
    switching off (they fail when the rule is broken); checked in a real
    browser that off is silent and that nothing plays before the first click.
- [x] **8.4 Phones and tablets** *(done 22 December 2026, before 11.7: the owner asked for it then, and drew the screen; the game screen only: tablets and the other pages are Phase 13)*
  - Build: a layout for small screens. After the owner's two pictures: one
    screen that never scrolls, a mobile game rather than a small window. The
    players along the top in slim pills (portrait, name, money; whose turn it is
    glows; a tap shows their properties), the board in the middle of the room
    left, as wide as the phone and up to a third taller than wide where the
    phone is tall enough (its size is measured, so larger text on the phone
    can't push anything off the screen), the latest news
    over a gold skyline, and a bar with Properties, Trade and History; the menu
    and the chat (online, with a red dot for new messages) are round buttons at
    the top. Each opens a sheet that slides up and closes with a swipe down, a
    tap outside or its X. The dice hop and twist when they can be rolled, and a
    tap rolls them; "Tap to roll" comes only after 15 s without a roll. Nothing
    shows while the dice roll and a piece moves, and there is no End turn: once
    a turn has nothing left to do it passes after 2 s, waiting while the player
    has a card or a sheet open or owes (the owner's suggestions). Windows
    lie over the whole board, so cards and their buttons are large.
    Phone features: a buzz on the player's turn online, the screen kept awake
    during a game, full screen from the menu, room for the notch, no zoom on a
    double tap. A phone always shows Model city (the owner: General needn't
    work there). Held sideways, the board stands on the left and the rest beside it.
  - How: `game/usePhoneLayout.ts` decides (upright, or under 540 px high),
    `screens/GameScreen.tsx` lays the same parts out for a phone,
    `panels/PhoneParts.tsx`, `game/phoneFeatures.ts`, `themes/city/phone.css`.
    11.7 to 11.9 must keep the phone screen working.
  - Achieve: ✓ a full game is playable on a phone: `npm run check:browser --
    --phone` plays one at 390 × 844 by tapping, and fails if the page scrolls
    or the board or a bar is cut off (CI and `check:pr` run it); tests for the
    parts (they fail when a rule is broken); checked by hand at 375 × 560,
    390 × 844, 412 × 915, sideways, and online on two phones.
- [ ] **8.5 Accessibility** (after 11.9)
  - Build: keyboard controls, screen-reader labels, good contrast, reduced motion.
  - Achieve: the game can be played with the keyboard only.
- **8.6 Speed**: moved into 13.7 on 22 December 2026 (#62 closed): it measures on a phone, fixes the slowest parts and adds a size budget.
- [x] **8.7 Dice that roll like real dice** *(added 16 December, #130)*
  - Build: the dice are thrown, tumble about a changing axis, land, bounce
    and settle on the number, starting from the number they showed; no jump
    between the rolling cube and the die lying still; the shadow follows the
    height; both themes.
  - How, as built: screen only (nothing in `shared/` or `server/`).
    `client/src/game/diceTumble.ts` works out each die's movement before the
    roll as frames, a small simulation: in the air a die turns at a steady
    speed about one axis, a new axis and a slower spin after each bounce; it
    never goes through the table (it stands on a corner or an edge when it
    touches it); once landed it rolls over an edge or two into its place
    and rocks to a stop. Only the last hop depends on the number, so the
    first part of a roll can't give it away; of the ways to end on it
    (edges, and the turns that look the same), the one nearest to how the
    die lies is used. `THROWS` gives each theme its throw: General a hard
    die thrown high and fast; Model city a toy block, lower and slower, that
    squashes as it lands and bounces three times. `dieKeyframes.ts` turns the
    frames into keyframes (the cube, the light on each face, the die's own
    shadow on the table and a soft one that follows its height), and
    `Dice.tsx` plays them with the Web Animations API, no library. A roll
    starts and ends on frames that look like the flat die (checked pixel by
    pixel in a browser). The dice's look is in theme variables (`--die-face`,
    `--die-radius`, `--die-shadow`, …, in `styles.css`); Model city sets its
    own: cream toy blocks with round corners, drilled pips and a big blue
    one. The time was 1 to 3 s from `random`; since 11.5 it comes from the
    game's random state.
  - Achieve: ✓ every number on both dice in both themes ends on the right
    face, pips the right way round (a die broken to end on the wrong face,
    one that slides instead of rolling, and one whose start depends on the
    number each fail the tests); ✓ the first third of a roll is the same
    whatever the number; ✓ smooth in a real browser (60 frames a second, no
    console errors); `check:browser` passes in both themes.
- [x] **8.8 Pictures ready before they are needed** · M *(added 24 December, #208)*
  - Why: a card's frame was fetched only when the card opened, so the card showed
    without it first, every time.
  - Build, part 1 (built): a loading page with real progress when the site is
    opened, for the cards, coins, still figures, board frame and van (1.7 MB). It lets
    people in after 10 seconds whatever happens. The browser keeps every built
    file (`client/public/_headers`), so a second visit goes straight in.
  - Build, part 2 (built): the walking pieces' sheets (5.8 MB) come in the background from
    the lobby on, this game's characters first, and a piece shows its still picture
    until its sheet is here; then the other characters, one file at a time, but
    not with the data saver or on a slow connection, and nothing new while the
    page is hidden. A second theme's pictures come when the host picks it.
  - How: docs/ARCHITECTURE.md, "Pictures before the game". It does the "only the
    theme in use" part of 13.7; making the sheets smaller stays there.
  - Achieve: on a slowed network every card shows with its frame at once
    ✓, and a blocked picture stops nobody from playing ✓.
- [ ] **8.9 Live chat** · M *(added 24 December 2026, at the owner's request)*
  - Build: players in a room talk to each other at once, as on a phone call: Join
    live chat, Mute, Leave call, and a light on who is speaking. Players only.
  - How: SPEC.md Part 2, C3. `client/src/game/liveCall.ts` holds the call,
    `panels/CallBar.tsx` shows it, `server/src/calls.ts` knows who is in it and
    `server/src/relay.ts` gets the relay's password.
  - Achieve: ✓ `check:online`: two real tabs hear each other, and a player is back
    in the call after a lost network and after a server restart. Still to do on the
    live site, once the relay's key is there: a call in a public room, and one
    between a phone on mobile data and a computer.
- [x] **8.10 Block and report a player** · S (#221) *(added 25 December 2026, at the owner's request)*
  - Build: anyone can stop seeing and hearing another player, and report a message or
    a player to the team, with a reason. Google Play asks for both.
  - How: SPEC.md Part 2, C4. `client/src/game/blocked.ts`, `dialogs/SafetyDialog.tsx`,
    `chat:report` and `server/src/reports.ts` (a Discord webhook).
  - Achieve: ✓ in two real browsers, a computer and a phone, a blocked player's
    messages and voice are gone for the one who blocked them only; ✓ `check:worker`:
    a report arrives with what was said.

**Phase done when:**
- [ ] People who try it understand the game without explanation.

## Phase 9: Launch · S

**Goal:** the game is live on the internet.

*9.1 to 9.3 describe the first hosting, on two services; 9.6 replaced it.*

- [x] **9.1 Production setup** (done before Phase 8, at the owner's request)
  - Build: settings through environment variables (port, allowed origin), a health check.
    The page host must answer `/room/*` with `index.html` (room links, 7.1).
  - Decided: the page and the server are hosted apart, the page on Cloudflare
    Pages and the server on Render (SPEC.md Part 2, D: why, and every setting).
  - How, as built: the server reads `CLIENT_ORIGIN` as a list of page
    addresses (`server/src/origins.ts`; a bad one stops it at start, and a
    built server without one warns); `/health` answers `{ ok, version }`. The
    page connects to the build setting `VITE_GAME_SERVER_URL` (only its origin:
    a path would be a Socket.IO namespace), or to its own address when unset
    (`client/src/serverAddress.ts`). Render's free server sleeps, so: the page
    connects as it loads, which starts waking it; without a connection it says
    "Connecting…", after 3 s "Waking up the game server" under a usable page,
    and "Can't reach the game server" only after 2 minutes (`serverWait`,
    replacing 7.6's 8 s); and `.github/workflows/keep-awake.yml` pings
    `/health` every 12 minutes in playing hours once the repository variable
    `KEEP_AWAKE_URL` is set; the hours are the variables `KEEP_AWAKE_START`
    and `KEEP_AWAKE_END` (UTC, default 13 to 19; checked on GitHub itself for
    the defaults, a range and one past midnight). Cloudflare Pages answers
    `/room/*` with `index.html` by itself (no `404.html`). How to deploy: README.
  - Achieve: ✓ `npm run build` plus `npm start` runs the game like production
    does: checked in a real browser with the page built with the server's
    address on one port and the server on another with `CLIENT_ORIGIN`
    (create, join from a room link, start, roll; sockets go straight to the
    server); a wrong `CLIENT_ORIGIN` shows the waking note with the page still
    usable, then recovers without a reload once fixed; a server that never
    answers shows "Can't reach" after 2 minutes, not before; no console errors.
- [x] **9.2 Host the server**
  - Build: deploy to Render (free web service; settings in SPEC.md Part 2, D);
    set `KEEP_AWAKE_URL` for the keep-awake ping.
  - Achieve: ✓ the health check works at a public URL:
    https://monopoly-game-ndw8.onrender.com/health answers `{ ok, version }`.
- [ ] **9.3 Host the client**
  - Live since 24 December 2026 at https://spinit.komnlabs.com, on the Worker of 9.6
    (README, Deploying). Before that the page was on Cloudflare Pages and the
    server on Render, which is deleted, and with it its keep-awake ping.
  - Checked there: a game in two browser tabs, one phone-sized, joined from the room
    link, with the same money on both; a reload and a lost connection; the largest
    voice message (sent by a script); `MOVE_KEY` signs the moves.
  - Still to check: a game on two real devices, a message spoken into a real
    microphone, and a deploy during a test game, which must come back.
  - Achieve: the game loads from a public URL.
- [ ] **9.4 Monitoring**
  - Build: server error logging and basic usage logs (the usage part is
    Phase 14, the admin dashboard; this step keeps error logging).
  - Achieve: we find out when something breaks.
- [ ] **9.5 Playtest**
  - Build: full games with friends on real devices; fix what they find.
  - Achieve: several full games finish without problems.
- [x] **9.6 One Cloudflare Worker** (added 24 December 2026, at the owner's request)
  - Build: the page and the server in one Worker on the free plan, playing as
    before. Why, and the limits: SPEC.md Part 2, D.
  - How, as built: `wrangler.jsonc` and `server/src/worker.ts` are all that know
    Cloudflare. Socket.IO is gone: `shared/src/wire.ts` (messages as JSON text,
    recordings as base64), `server/src/hub.ts` (connections and rooms, a ping
    every 25 s) and `client/src/connection.ts` (connects by itself, keeps what is
    written meanwhile, refuses answers that can't come). `connections.ts`, the
    rooms, the clock and the limits are as they were. The server's tests run the
    page's own connection against the hub in memory (`server/src/testing/lines.ts`).
  - Achieve: ✓ all the online tests pass on the new connection; `npm run
    check:worker` runs the built game in Cloudflare's runtime (addresses, versions,
    another site refused, the largest voice message, a restart); `npm run
    check:online` plays it in real browsers and restarts the server mid-game: the
    page brings the game back by itself.
- [x] **9.7 Rooms are saved** (added 24 December 2026, at the owner's request)
  - Build: open rooms and their games survive a deployment or any other restart
    of the server, also before the game starts. No changes to the screens.
  - How, as built: docs/ARCHITECTURE.md, "Rooms are saved"; what players notice:
    SPEC.md Part 2, C, "If the server restarts". Past Cloudflare's daily limit of
    written rows the server couldn't start at all, so saving stops well before it
    (SPEC.md Part 2, D) and the browsers' copies (6.5) stay as the way back.
  - Achieve: ✓ a test restarts the server after each thing that can happen to a room
    and finds the same room; `npm run check:worker` restarts it in Cloudflare's
    runtime with a waiting room and a game, with the storage kept and deleted; `npm
    run check:online` does it in a real browser during a game.
  - Next (proposed): measure how many rooms 128 MB holds. Coming back after closing
    the tab would need the seat's token kept longer in the browser.
- [x] **9.8 Privacy policy and terms of use** · S (#222) *(added 26 December 2026)*
  - Build: both pages, linked from the home page, and accepting the terms before a
    player's first online game.
  - How: SPEC.md Part 2, C5. `client/src/screens/LegalText.tsx` (the words),
    `TermsDialog.tsx`, `game/terms.ts`.
  - Achieve: ✓ both open by their address, with no server, on a computer and a phone;
    ✓ `check:online`: no room before the terms are accepted, and nobody is asked twice.
    Before the launch: someone with legal knowledge reads them.
- [x] **9.9 One agreement before playing online** · S (#288) *(added 28 December 2026, at the owner's request)*
  - Build: one window with one button, **Agree and play**, instead of a box to tick and then the question
    of 14.12. It covers the terms, the privacy policy, being 13 or older and being counted on coming back.
    Asked once; again only when the terms change in an important way. No email address, no account.
  - How: `TermsDialog.tsx`, `game/terms.ts`, `game/counted.ts`; docs/ADMIN.md, section 6. Counting is
    turned off in the privacy policy. Earlier answers stay.
  - Achieve: ✓ tests: nothing is kept before the press, and an earlier no stays a no; ✓ the online, phone,
    tablet and admin checks reach the room with one press; the words and the button are in sight together at
    every phone size. Open: whether one yes for both is enough in the EU (nobody with legal knowledge has read it).

**Phase done when:**
- [ ] 🚀 Anyone with the link can play a full game online.

## Phase 10: Theme boards · L

**Goal:** the host picks a themed board; the rules are the same on every one.
**Plan:** [docs/THEMES.md](docs/THEMES.md) (names, card texts, colours, who
does what). It doesn't wait for Phase 9.

- [x] **10.1 Design sheet** (#110)
  - Build: a mock-up page of the whole board, a tile card, a drawn card, the
    dice and the pieces, from sections 4 to 6.
  - As built (28 December 2026): [docs/last-encore/sheet.html](docs/last-encore/sheet.html), one page with every drawing in it.
    Three names were real places or events and were changed (docs/THEMES.md, section 4). Merging it is the yes to
    the look and the names.
  - Achieve: the team agrees on the look and the names.
- [x] **10.2 Themes in the engine** (Gaya; #111)
  - Build: a game knows its theme; tile names and card texts come from it.
  - How: `themeId` in the settings, `shared/src/themes/`, a `tileName` helper
    for the engine's messages. The saved-game version goes up.
  - As built (27 December 2026): each theme's words are one file in `shared/src/themes/`, and `words.ts`
    looks them up. A tile and a card in the engine have no name or text of their own, so code that shows one
    without asking the theme doesn't typecheck. `themeId` was built with Model city, and the saved game didn't
    change again, so its version stays. The words "station" and "utility" and the pages before a game are the same in every theme.
  - Achieve: ✓ tests show every theme has all 40 names and 32 cards, and that each card says what it does; a
    Model city game reads as it did; whole games in a made-up theme never say one of Model city's words.
- [x] **10.3 Themes on the screen** (Gaya, after 10.2; #112)
  - Build: colours, icons, dice, pieces and the centre come from the theme.
  - How: turn the fixed colours in `client/src/styles.css` into CSS variables.
  - As built (28 December 2026): how a game looks is one shared sheet, `client/src/themes/game.css`, which names no
    colour; a theme is a sheet of values for its variables (`themes/city/city.css`) and a `Look` for the pictures, the
    sets' colours and what the pieces are called. `themes/colors.test.ts` fails on a colour in a shared sheet and on a
    variable a theme forgot. Tablets show the game's theme; a phone still shows Model city always.
  - Achieve: ✓ Model city looks the same: with the values put back in place of the variables, every rule is what it
    was, and pictures of 14 screens on a computer, a tablet and a phone match. Other values change the whole screen.
- [x] **10.4 Choosing a theme** (Gaya; #113)
  - Build: a picker with a preview on the setup screen and in the waiting room.
  - How: one more room setting (`room:settings`), set by the host.
  - As built (28 December 2026): the pickers came with Model city. A public room says its board in the home page's
    list too, from the server (`RoomListing.themeId`).
  - Achieve: ✓ everyone in a room sees the host's choice before the game starts: `npm run check:online` has the host
    pick a board, and checks the list, the other player's waiting room, both games, and one after a reload.
- [x] **10.5 Last Encore: words** (#114)
  - Build: sections 4 and 5 in `shared/src/themes/`.
  - As built (28 December 2026): `shared/src/themes/lastEncore.ts`. Players can't pick it before its look is finished
    (10.7), so the tests play in it by lending its words to Model city (`withWords`). Two card texts changed, because
    they said "Start" and "hotel". A theme now also says how it writes a paid tax ("for the smashed guitar") and its jail card with "a" or "an".
  - Achieve: ✓ whole random games in it show none of Model city's names, on any screen, in the log or in the engine's messages.
- [x] **10.6 Last Encore: board** (#115)
  - Build: colours, logo, centre art, tile cards and card backs.
  - As built (28 December 2026): `client/src/themes/lastEncore/`: the design sheet's drawings, which moved there, and a
    sheet of values. The icons came with it, because the cards show them. The theme is in `THEMES` but not offered to
    players (`UNFINISHED`) until 10.7, because its dice and pieces are still Model city's. A phone shows Model city's
    look with this theme's words, as in every theme.
  - Achieve: ✓ pictures of 14 screens match the design sheet, and whole games play in it on a computer and a tablet with
    no console errors. Every tile's words fit at 6 sizes, and `npm run check:browser` now checks that in any theme.
- [x] **10.7 Last Encore: dice, pieces, icons** (#116)
  - Build: the dice colours, 8 pieces and the icons in section 6, as SVG files.
  - As built (28 December 2026): players can pick Last Encore now. The icons came with 10.6. Each piece is one drawing;
    its coins and the 8 frames it plays while moving are made from it (`npx tsx docs/last-encore/pieces.ts`). The
    waiting room shows the theme's board in 3D with a stage and a crowd on it, and its pieces on the stands.
  - Achieve: ✓ every piece can be told apart on the board, by its shape and by the glow in its player's colour.
- [ ] **10.8 Playtest** (everyone; #117)
  - Build: whole games on a computer and a phone, one of them online with 4
    players; fix what they show.
  - Played by machine on 28 December 2026: a whole game in each theme on one screen until it ended, and an online game with
    four people at four sizes of computer and tablet. Found and fixed: with the chat open on a small tablet sideways
    (1024 × 768) "Your turn" broke into two lines over the logo, in every theme; the tablet check now plays at that size.
    **Still to do: the same games with real players.**
  - Achieve: **Last Encore is finished.** A later theme needs only its words
    and pictures.

**Phase done when:**
- [ ] A host picks Last Encore and a whole online game is played on it, with no
  General name or picture left.

## Phase 11: Model city look · L

**Goal:** the Model city theme looks like the design the owner approved on 16
December 2026, on every page. General stays as it is.
**Plan:** [docs/MODEL-CITY.md](docs/MODEL-CITY.md) (what was decided, what each
step holds, what to watch out for). The rules don't change.

It comes **before 8.5 and 10.3**, which work on the same pages (8.4 was done first, at the owner's request; 8.6 moved into 13.7).

- [x] **11.1 Pictures, fonts and colours** · S (#119)
  - Build: the pictures and fonts in the project; colours and buttons as CSS
    variables in `client/src/themes/city/`.
  - Achieve: a test finds every picture; General looks as it did before.
  - So far: the lobby pictures, the last ones missing, came with 11.7.
- [x] **11.2 Pieces and buildings on the board** · M (#120)
  - Build: 3D coins and characters, the new house and hotel, and the rules for
    several pieces on one tile.
  - Achieve: one to six pieces can be told apart on every kind of tile; four
    houses fit a strip on every side of the board.
  - Added 19 December 2026 (the owner's frames): pieces stand without a disc, with a
    shadow, and play 8 frames while they move.
  - Added 20 December 2026: the dog stands up, walks (up to 4 tiles) or runs, and sits down;
    while it waits it scratches, tilts its head or yawns at random. It turns on the corners and
    goes up and down the sides seen from behind and from the front (`client/src/dog/`).
  - Added 20 December 2026: the cat does the same with its own frames, and licks its paw while it
    waits (`client/src/cat/`).
- [x] **11.3 The game screen** · M (#121)
  - Build: chat, players, properties and the middle of the board; the coin flip
    when the turn passes.
  - Achieve: your turn, waiting, jail, owing, lost connection and after
    bankruptcy all match the design.
- [x] **11.4 The property card, buying and auctions** · M (#122)
  - Build: the new card, 260 by 458 px, with its buttons beside it; the Buy and
    auction windows.
  - Achieve: every amount on the 28 cards equals the engine's; the card is the
    same size on every screen.
  - Added 19 December 2026: the harbour look (the owner's board and cards) for a game in Model
    city.
  - As built: the card and its buttons are from the owner's pictures of 20 December 2026. It is
    340 px wide, and less where the board is small. The other players see the card, with who
    is deciding (`dialogs/buyInfo.ts`). After buying it closes: build, sell and mortgage
    are on the card that a click on the tile opens (the owner, 20 December 2026). Who holds the rest of the set isn't on it: the owner's picture
    has no place for it.
  - Achieve: ✓ a test compares every amount on the 28 cards with what the engine charges or pays
    (`PlaceCard.test.tsx`); checked between two browsers in one room.
- [x] **11.5 Cards that open and close together** · M (#123)
  - Build: picture cards for Surprise, Treasure, tax and paying rent, with no OK
    button; the dice roll for the same time in every browser.
  - Achieve: ✓ a test shows two browsers open and close each card at the same time,
    also with reduced motion (`game/playMove.test.ts`); two real browsers were at most
    4 ms apart.
  - As built: no OK in every theme; Luxury Tax has a card in Model city. The card for
    paying rent is left out until the owner decides (docs/MODEL-CITY.md, section 5).
- [x] **11.6 Trades, offers and questions** · S (#124)
  - Build: the trade and offer windows; our own windows instead of the browser's
    question boxes.
  - Achieve: ✓ no `window.confirm` is left (a test looks, and the browser check fails
    if the page opens one).
  - As built: the question windows are the same in every theme. They ask before
    bankruptcy, before a new game, and before a player who is out leaves a game that is
    still going; the safe answer has the keyboard.
- [ ] **11.7 Lobby pages** · M (#125)
  - Build: home, waiting room, invite, messages and the one-screen setup.
  - Achieve: two browsers create, join and start a room as before, in the new look.
  - So far: home, waiting room and invite. Left: message pages and the one-screen setup.
- [ ] **11.8 Results** · S (#126)
  - Build: the results page.
  - Achieve: a win, a last place and a turn limit all match the design.
- [ ] **11.9 Clean up and playtest** · S (#127)
  - Build: remove styles no theme uses; play whole games.
  - Achieve: the owner plays one game on one screen and one online, and signs the
    look off.

- [x] **11.10 The waiting room shows the theme's board** · M (#195)
  - Added 23 December 2026 at the owner's request, from their pictures; comes before 11.9.
  - Build: the waiting room drawn again: the picked theme's real board in 3D over the
    players, the theme as a picture with round buttons (themes still to come locked,
    "Soon"), short house rules with icons, the chat on the right, and a bar at the foot with
    your piece and Start game. On a phone one screen: the board and players at the top,
    then Theme, Your piece, House rules and Chat rows (rules and chat open as sheets).
    The characters on their stands play their own motions at random, and one as soon as a
    piece is picked. On a computer narrower than 1260 px the chat opens from the top bar.
  - How: each theme brings its room pictures (`Look.room`: the 3D board, a picture and a
    round button); Model city's are a Blender render of the real board with the harbour
    built in its middle (`~/monopoly-game-art/lobby/room-design-2026-12-23/`). Only the
    waiting room changes with the theme; home and invite stay the same for everyone.
  - Achieve: ✓ two browsers made, joined and started a room as before, with no console
    errors; picking a theme changes the board for everyone in the room (a test; Model city
    is the only theme for now); on a phone (390 × 844, 360 × 740 and sideways) the waiting
    room fits one screen without scrolling, and on computers from 1024 × 768 to
    1920 × 1080 nothing is cut off. A piece played a motion within a second of being
    picked, then more at random. `check:browser` passes on a computer and a phone.

- [x] **11.11 The first page** · M (part of #125)
  - Added 28 December 2026 at the owner's request, from their picture: the first impression, very
    simple. It replaces the home page of 11.7; the invite page keeps the night street.
  - Build: a raccoon with a key and an owl with a scythe on the board under a full moon, the game's
    name in gold, a name box and one large red Quick Play. Create Room, Join by Code, the public
    rooms and How to play (new: four lines) open in the same place, with no window over the page,
    and close with their own button, Escape or the phone's Back. One screen on every size, with
    nothing to scroll to: upright the heroes stand over the controls, which are under the thumb.
  - How: `screens/HomeScreen.tsx`, `screens/HomeScene.tsx` (the pictures) and `screens/home.css`
    (its own colours, the same for every theme). Pictures in `assets/home/`, a smaller one of each
    for a phone; the design and what they were made with are in `~/monopoly-game-art/home-page/`.
  - Achieve: ✓ two browsers create, join and start a room as before; every part fits one screen
    from 320 × 568 to 2560 × 1440, upright and sideways, with buttons of 44 px and nothing over
    anything else (`check:browser -- --phone` and `--tablet` look at them); a phone downloads no more
    than the budget for the home page allows (`check:size`).

**Phase done when:**
- [ ] In Model city no page shows General's look, and `check:pr` passes.

## Phase 12: Computer players (bots) · L

**Goal:** nobody waits in an empty room. Bots with real first names join at
human-looking times and play, trade and chat like people, marked with a small
robot so nobody is fooled.
**Plan:** [docs/BOTS.md](docs/BOTS.md) (the owner's decisions of 22 December
2026, and how each part works). **Built by Akindu**, alongside Phase 11.

The order matters: the brain first (12.1 to 12.3, `shared/` only), then the
engine (12.4), then local games (12.5), then online (12.6 to 12.8), then the
checks and a playtest (12.9). Steps 12.5 to 12.8 touch pages Phase 11 also
changes: pull `main` before each (docs/BOTS.md, section 11).

- [x] **12.1 Bot brain: playing a game** · M (#160)
  - Build: `chooseBotMove(state, botId, personality, random)` returns the move
    a bot makes now, or null when the game isn't waiting for it: rolling,
    buying or declining, auction bids, jail, Income Tax, building, raising
    money when owing, ending the turn, and bankruptcy only when nothing is
    left. It turns down every trade offer for now. Four personalities
    (Careful, Steady, Bold, Trader) and a skill that sets how often it makes
    small mistakes.
  - How, as built: `shared/src/bots/brain.ts` (`chooseBotMove`, and
    `explainBotMove` with the reason and any mistake), `value.ts` (a tile's
    worth to a player: more when it completes a set, blocks one or starts one,
    less in a set already split; stations by count; the worst and average rent
    on the next roll; the money it could raise), `personality.ts` (the numbers
    of docs/BOTS.md, section 4; bids are the price times the style's factor
    plus half what a tile adds to a set, all of it for a trader; a skill of
    0.6 to 1.0 makes a mistake on 8 % to 2 % of the choices where one can
    happen, such as skipping a house or bidding $10 over its limit). It
    chooses only from `availableActions`, `actionTiles` and `actionOffers`,
    checks its own move before returning it, and never buys, bids or builds so
    that it couldn't pay the worst rent it could land on next, not even by
    mistake. Owing, it mortgages lone tiles first, then stations, then whole
    sets, and sells houses last. `shared/src/testing/botGames.ts`
    (`playBotGame`) plays a game with bots and the game checker's players at
    any seats, runs the auction countdown, and checks every bot move against
    the brain's promises (`botPromiseBroken`). `npm run check:bots`
    (`scripts/check-bots.ts`) plays 200 four-bot games and 200 of one bot
    against three of the checker's players; `check:pr` and CI run it.
  - Decided (22 December, with the owner): the checker's players trade with
    each other at random, which is how they complete most colour sets, so a
    bot that can't trade yet wins about 8 % against them (and its fair share,
    about 26 %, when they don't trade either). Winning at least 40 % against
    them moved to 12.2; `check:bots` reports both now.
  - Achieve: ✓ unit tests for set positions (it buys what its personality
    should, never goes bankrupt while it can mortgage, takes the cheaper tax,
    jail, auctions, building, raising money) and in more than 5,000 positions
    from random games every style always has a move the engine allows;
    ✓ `check:bots`: 200 four-bot games all end with a winner (about a third by
    the last player left, the rest at the turn limit, where the richest wins:
    without trading, sets are rarely completed), no bot is ever stuck, the
    slowest decision 2 ms (5 ms over four seeds; the limit is 20 ms), and each
    style wins 20–31 % over four seeds; with `--check` every action of 600
    games also passes the game checker's checks; ✓ breaking a choice on
    purpose (the dearer tax, bankruptcy while it could mortgage, buying into a
    rent it couldn't pay, ignoring a careful bot's reserve, selling houses
    first) fails the tests. ✗ moved to 12.2: one bot against three of the
    checker's players wins at least 40 %.
- [x] **12.2 Bot brain: trading** · M (#161)
  - Build: bots answer offers (accept when they gain by their own value,
    never give a full set away cheaply) and send their own on their turn,
    mostly to complete a set, at most one every few turns, never the same one
    twice after a refusal.
  - How: `shared/src/bots/trading.ts`, using `value.ts`; a short list of
    candidate offers, not every possible one.
  - Achieve: unit tests (a fair offer is accepted, a lopsided one refused, a
    set-completing offer is made); `check:bots` shows offers sent and
    accepted, games still all end with a winner, and personalities stay
    within 15–35 %; and (moved from 12.1) one bot against three of the game
    checker's "play to win" players, who trade with each other, wins at least
    40 % (a fair share is 25 %), checked by `check:bots`.
  - Done 22 December 2026. A bot's offer memory (`BotMemory`, fed with
    `rememberEvents`) is kept by whoever runs the bot: the tournament now,
    `useLocalBots` and `useOnlineBots` later. A set may go to another player
    only for 75 % of its price on top of its value to the bot. After a refusal
    the bot offers more for the same tile, until the price leaves it under
    $20 gain. Results (200 four-bot games, 200 versus games): styles won
    16–35 %, one bot won about 70 % against three trading checker players
    (24–25 % when nobody trades), slowest decision 5–10 ms.

- [x] **12.3 Human timing and names** · S (#162)
  - Build: how long a bot waits before each kind of move (1–4 s simple, 3–8 s
    choices, 5–15 s for an offer, sometimes a longer pause, never over 20 s),
    and about 150 real first names with a pick that never repeats a name in
    the room.
  - How: `shared/src/bots/timing.ts` (`botDelay`), `names.ts`
    (`pickBotName`); numbers in docs/BOTS.md, sections 6 and 7.
  - Achieve: tests that 10,000 delays of each kind stay within their limits
    and look varied, and that names stay unique ignoring case.
  - Done 23 December 2026. Speed is a number per style
    (`StyleNumbers.speed`: Careful 1.3, Bold 0.7, the others 1). The long
    pause is added before the speed factor, then the 20 s cap. 151 names.

- [x] **12.4 Bots in the engine** · S (#163)
  - Build: a `bot` flag on players, and the game ends at once when only bots
    are left (the richest wins), with a new `onlyBotsLeft` event.
  - How: `Player.bot`, `NewPlayer.bot` in `createGame`; the ending runs after
    every action in `applyAction`, then `endGame` with `rankByWealth`. No
    other rule reads the flag. `SAVE_VERSION` goes up. The event needs
    `eventQueue.ts`, `describeEvent.ts`, `sounds.ts` and the game checker
    (feature list, a check in `checkEvents`, games in `standardPlans` with
    bot seats whose people go out).
  - Achieve: unit tests (the last person going bankrupt or leaving ends the
    game; a bot leaving doesn't); `check:games` reaches `onlyBotsLeft`;
    breaking the ending on purpose fails the tests and the checker.
  - Done 23 December 2026. `endIfOnlyBots` (`rules/winning.ts`) runs at the end
    of `applyAction`, so when a person's bankruptcy passes the turn first, the
    game then ends on the next player's turn: the history gets two points
    that action (a turn started, and the end). The checker's new `bots` plan
    marks the last seats as bots and has the server take people out; its
    `checkState` fails a game that goes on with only bots in it.

- [x] **12.5 Bots in a local game** · M (#164)
  - Build: on the setup page each seat can be a person or a bot (the bot gets
    a name and a personality at random; at least one person). Bots play by
    themselves with human timing; the screen shows no buttons for a bot's
    turn. The robot mark on player cards, the phone's player pills and the
    results page, in both themes.
  - How: `client/src/game/useLocalBots.ts` watches the game from
    `useLocalGame` and waits for the playback to finish before each delay;
    `BotMark.tsx` used everywhere; `check:browser` gets `--bots`.
  - Achieve: one person plays a whole local game against three bots, in
    General, in Model city and on a phone; `npm run check:browser -- --bots`
    (and with `--theme city`, `--phone`) passes; a reload mid-game keeps the
    bots playing.
- [x] **12.6 Bots in online rooms** · L (#165)
  - Build: the host's "Add bot" (and remove) in the waiting room; bots
    run in the host's browser, and when the host leaves or loses the
    connection another person's browser takes them over; the robot mark in
    the waiting room and the room list.
  - How: `room:addBot`, `room:removeBot`, `Seat.bot`, `Room.botRunner`, and an
    optional `as` on `game:move` and `offer:looking`, accepted only from the
    runner for a bot seat (`server/src/rooms.ts`, `connections.ts`,
    `shared/src/protocol.ts`); `client/src/game/useOnlineBots.ts`. The host
    role never passes to a bot. A short section in SPEC.md Part 2.
  - Achieve: server tests (only the runner may speak for a bot; the runner
    changes when it leaves; a late move from the old runner is refused); two
    browsers and three bots play a game, the host's tab closes mid-game, and
    the bots play on from the other browser with both screens agreeing.
  - Done 24 December 2026. The runner's bots keep the same style and skill
    when another browser takes over (derived from the seat id); what they
    remember of their own offers is lost. Bots agree to a kick vote once a
    person has voted, or a room with a bot could never kick an idle person. `npm run check:online` (in
    `check:pr` and CI) plays two browsers and three bots, closes the host's
    tab, and checks the bots play on and a watcher agrees.

- [x] **12.7 Public rooms fill themselves** · S (#166)
  - Build: a public room nobody joins for 20–60 s gets a bot, then one more
    every 5–25 s until full; a person who arrives before the start takes the
    newest bot's seat; the room list shows "2 players + 3 bots".
  - How: timers in `server/src/rooms.ts` with a random function passed in, so
    tests choose the times; private rooms never fill themselves.
  - Achieve: server tests with chosen times (first bot, the gaps, full, a
    person replacing a bot, the timer starting again when a person joins);
    checked by hand: open a public room alone and watch it fill.
  - Done 24 December 2026. Checked with the real timers in a browser: the first
    bot came at 36 s, then 25 s and 8 s later, and a person arriving in the full
    room took the newest bot's seat. The room list says "2 players + 3 bots" and
    shows Join, not Full, while a bot can give up its seat.

- [x] **12.8 Bot chat** · M (#167)
  - Build: short written English lines at game moments (big rent, a set,
    jail, auctions, trades, bankruptcy, winning) and replies to "hi", "gl",
    "gg", "lol", their name, and "are you a bot" ("yep, I'm a bot 🤖"); each
    bot has its own chattiness; no AI.
  - How: `shared/src/bots/chat.ts` (lines with `{name}`, `{tile}`,
    `{amount}`), sent by the runner with `chat:send` and `as`; at most one line
    per bot per 60 s and one bot line per room per 20 s, after 1.5–5 s of
    "typing"; never repeats what a person wrote.
  - Achieve: tests for the limits and that every line fits `MAX_CHAT_LENGTH`;
    in a two-browser game the bots speak now and then and never flood.
  - Done 24 December 2026. An honest "are you a bot?" answer is never dropped:
    it waits for the room's gap if another bot has just spoken. `check:online`
    asks the question before and after the host's tab closes, and checks that
    every bot line is in the book and that bot lines keep the limits.

- [ ] **12.9 Checks and playtest** · S (#168)
  - Build: bot games in `check:full`; the online check gets a room with bots
    and a runner that leaves; tune the personalities and timing after a
    playtest.
  - How: `scripts/check-pr.ts` and the CI workflow run `check:bots`.
  - Achieve: `check:pr` passes with the bot checks; the owner plays a public
    room that fills with bots and says the bots feel like people.
  - Built 24 December 2026 (not ticked: the owner's playtest, and tuning after
    it, are still to do). `check:full` plays full games with bots (20 of 100:
    all ended with a winner, 16 won by a bot, 15 ended with only bots left); a
    whole online game with bots, over sockets, is a server test; `check:online`
    has the room with bots and the runner that leaves (12.6), and a phone as
    its watching tab. Found on the way: with five or six players the phone pills
    hid the robot with the name (12.5): now a badge on the pill. A try at
    retuning the styles from the tournament was dropped: with 200 games each
    share moves by about ±3 points between seeds, more than the change did (five
    seeds: Careful 17.7 → 18.6 %, Trader 30.4 → 27 %, more failures).

**Phase done when:**
- [ ] A person alone can open a public room, see it fill with bots at
  natural times, and play a whole game against them, on a computer and a phone.
  *Checked so far: a room fills at 20–60 s, then 5–25 s (in a browser, 12.7); a
  whole online game with bots to a winner, over sockets (a test); two browsers
  and bots with a phone watching, the host's tab closing mid-game
  (`check:online`). Not done: the owner playing a public room by hand.*
- [x] Every bot is marked (cards, pills including with five or six players,
  waiting room, room list, results), and `check:pr` passes.

## Phase 13: Mobile · L

**Goal:** the game feels like a mobile game. Every page works in a phone
browser, upright and sideways, and on tablets; then the game installs to the
home screen like an app and tells players when it needs them.
**Plan:** [docs/MOBILE.md](docs/MOBILE.md) (the owner's decisions of 22
December 2026, how a mobile game feels, the sizes to check, and each step).
**Built by Ravimal**, alongside Phase 11. It builds on 8.4, the phone game
screen. Every pull request has phone screenshots for the owner to approve.

Part A (13.1 to 13.7) makes every page work in a phone browser; Part B
(13.8 to 13.10) turns it into an installable app. 13.3 waits for the owner's
11.7 and 11.8; if they aren't merged, 13.4 goes first.

**Part A: the phone browser**

- [x] **13.1 Join on a phone** · M (#171)
  - Build: the invite link opened on a phone, to the start of the game: the
    invite page, typing a name, the waiting room (host's settings, theme
    picker, chat, Start), watching, lost connection; the host shares the link
    with the phone's share sheet.
  - How: `screens/` (invite, lobby, room settings) and `lobby.css`, phone
    rules in `@media` blocks; `navigator.share` with Copy as the fallback.
  - Note (23 December 2026): the waiting room's phone layout (one screen, rows that open
    sheets) comes with 11.10; 13.1 checks it on real phones and sideways.
  - Achieve: `check:browser --phone` gets an online part (one page makes a
    room, a second phone page joins by the link, they start and play);
    screenshots at three sizes.
  - Done (26 December 2026): every button in the invite page and the waiting room is at least
    44 × 44 px (the top bar, the seats' Invite and Add bot, the piece coins in two rows of four);
    a phone too short for the room scrolls up and down, never sideways, with Start staying at the
    foot; "connection lost" lies in the page's flow (over the board when sideways) and a seat's
    "Connection lost" wraps instead of running into the next seat; the invite page's name and Join
    the room both stay on the screen with the keyboard up, also on a phone held sideways; the
    Invite button opens the phone's share sheet where there is one (`game/shareInvite.ts`), and
    Copy stays elsewhere. `scripts/check-phone-online.ts` is the check's online part. Sideways, a
    seat's own Invite is hidden (the top bar's is one tap away): see the pull request.
- [x] **13.2 Windows in a game on a phone** · M (#172)
  - Build: every window fits a small phone and works with a thumb: the
    property card (a tap explains what hover explains on a computer), the
    auction, the trade builder and offer (two tabs instead of two columns),
    Income Tax, picture cards, debts, bankruptcy, questions, jail, the menu.
    The phone's Back button closes the top window or sheet.
  - How: `dialogs/`, `panels/`, `themes/city/phone.css`.
  - Achieve: the phone browser check also trades and raises money when
    owing; screenshots of every window at 360 × 640, 390 × 844 and sideways.
  - Done (26 December 2026): every button in every window and sheet is at least 44 × 44 px; the
    trade builder's two sides are two tabs with a count each, and an offer to answer shows its sides
    one under the other; the auction's foot is two rows of 44 px (the card is a little smaller on a
    phone); the card's icons wear their names (Build, Sell, Mortgage); owing says "Open Properties"
    instead of "click"; the phone's Back button closes the top sheet or card
    (`game/backStack.ts`, `useBackToClose`) and leaves nothing behind when a window is closed
    another way. Found on the way: a game on a phone held **sideways** was drawn with the board
    0 px wide (`.app` centred what the grid held); fixed. `scripts/check-phone-windows.ts` is the
    check: every window at three sizes, a trade built, sent and accepted, money raised while owing,
    the bankruptcy question, and Back.
- [x] **13.3 Home, setup, results and message pages on a phone** · M (#173)
  - Build: the home page and room list, the setup screen, the results page,
    the message pages and the loading screen.
  - How: after the owner's 11.7 and 11.8, which rebuild those pages.
    **The setup page is done** (23 December 2026, the owner asked for it before
    11.7): on a phone it is a screen of its own, not the form in the board's
    middle. The players are in a box that scrolls if six don't fit; a tap on a
    piece opens the others under the name; the players' figures stand in the
    room left over; the theme, then a big Start button at the foot. On its side
    the players are on the left, the theme and Start on the right. The phone
    browser check fails if it scrolls, cuts something off, or a tap on a piece
    doesn't work.
  - Achieve: the phone browser check goes from the home page to the results.
  - Done (26 December 2026), before 11.8, so the results page of today was fitted, not rebuilt: what a phone changes on
    these pages is in one file, `screens/pages-phone.css`. Buttons are 44 px with a finger, also on a tablet. Home: Play and
    the friends' part are on the screen without scrolling, sideways too. Results: the buttons stay at the foot, the money
    table becomes a block for each player, the graph is drawn narrower so its words can be read. A message's buttons go
    under each other, and the loading page fits one screen with its little game.
    `scripts/check-phone-pages.ts` looks at each page at the three sizes, then goes from home to the results as a player.
- [x] **13.4 Coming back after switching apps** · M (#174)
  - Build: the page reconnects at once when it is shown again, jumps over the
    moves it missed, and a "While you were away" sheet says what happened.
    The leave rules don't change (the owner).
  - How: `visibilitychange`, `pageshow` and `online` in `useOnlineGame.ts`;
    a quick catch-up in the playback; `panels/AwaySheet.tsx`.
  - Achieve: unit tests for the summary; the browser check freezes the page
    for 20 s and it comes back caught up, with the engine's money.
  - Done (26 December 2026): the page asks the server a question when it is shown again (`Connection.wake`:
    visibility, `pageshow`, `online`) and makes a new connection at once if there is no answer in 3 s; moves
    that arrive while the page is hidden are taken in at once, with no animation (`usePlayback.catchUp`);
    moves missed on a lost connection are found by comparing the rejoined game with what the tab had
    (`missedMoves`); `awaySummary` words what happened (buys, rent paid to and by you, offers waiting, whose turn,
    the seconds left if it is yours) for `panels/AwaySheet.tsx`, said once and only if the player was away 4 s or
    more; the sheet also shows when it is your turn (with the seconds left) or the game is over, even if nothing else
    happened; a local game is saved when the page is hidden (only if this tab has something unsaved, so a second
    tab can't overwrite the first's progress). The phone check leaves a guest away for 20 s three ways (hidden,
    connection dead, frozen by `Page.setWebLifecycleState`) and checks each comes back caught up in 8 s, with the
    host's money, and told.
- [x] **13.5 Gestures and board zoom** · M (#175)
  - Build: pinch and double-tap to zoom the board, drag to look around, back
    out by itself when a piece moves or a card opens; long-press a tile for
    its card; swipe the player row.
  - How: `game/useBoardZoom.ts`; `touch-action` and `overscroll-behavior`
    so the browser's own zoom and pull-to-refresh stay out of a game.
  - Achieve: unit tests for the zoom limits; the browser check pinches and
    the board stays on the screen.
  - Done (26 December 2026): pinch or double-tap zooms into the board (to 2.6 ×), a finger drags it, and its edges
    never come in from where they were at rest (`game/boardZoom.ts` the numbers, `game/boardGestures.ts` what the
    fingers mean, both plain and tested; `useBoardZoom.ts` hears them, with no pointer capture so a tap still reaches the
    tile or the dice); it is at rest, and can't be zoomed, while a piece moves or a card or window is open; a "Zoom out"
    button stands in the news' place while zoomed, and the turn doesn't pass by itself then; a long press (0.5 s) on a
    tile shows its card, a drag or pinch takes the click after it, a tap that wanders does not; six players slide in their row, which keeps the
    player whose turn it is in sight; the game page can't be pinch-zoomed or pulled to refresh (`touch-action`,
    `overscroll-behavior`, and Safari's `gesturestart`). `scripts/check-phone-gestures.ts` does all of it with real touch
    events. Every browser check now also finishes a game (`scripts/check-game-end.ts`): results, the board, the results again.
- [x] **13.6 Tablets** · M (#176)
  - Build: a tablet gets the computer layout made touch-ready (an upright one
    a taller version), in both themes.
  - How: `PHONE_LAYOUT` gets a width rule; `pointer: coarse` makes buttons
    large and tooltips open on a tap.
  - Achieve: `check:browser --tablet` at 768 × 1024 and 1180 × 820 in both
    themes; the phone check still passes.
  - Done (26 December 2026): `PHONE_LAYOUT` has a width rule (a phone upright is at most 700 px wide, sideways at most
    1000), so a tablet wider than that gets the computer layout, and a page being typed in keeps the layout it has when
    the keyboard makes it short (`game/steadyLayout.ts`). Upright, the board is on top and the panels
    under it, with the chat beside them online (`themes/tablet.css`). With a finger (`pointer: coarse`): 44 px
    buttons, the dice rolled by a tap, words under a card's icons, no keyboard hint, and a tooltip opened by a tap where a
    tap does nothing else (`panels/TapTips.tsx`). The setup page and the waiting room have their one-column layouts on
    an upright tablet. `scripts/check-tablet.ts` opens the windows of a game at both sizes, taps with real touches, and
    plays two tablets online at 13 sizes, in the live chat and not, with the keyboard up. The results and setup pages'
    own buttons are 13.3's. Model city is the only theme now.
- [x] **13.7 Lighter on data and battery** · M (#177)
  - Build: measure on a mid-range phone, then smaller pictures, only the
    theme in use, later loading of rarely used parts, nothing running while
    the page is hidden, fewer effects with the data saver.
  - How: numbers before and after in docs/MOBILE.md; `scripts/check-size.ts`
    with a size budget, run by `check:pr` and CI.
  - Achieve: the numbers improve; the size check fails when a large picture
    is added on purpose. It replaces 8.6 Speed.
  - Done (26 December 2026): the numbers are in docs/MOBILE.md, 13.7. The home page opens without waiting for the game's
    pictures; a game waits only for its own pieces'; a phone never fetches the walk of a piece nobody picked, and gets the
    middle of the night street instead of all of it; with the data saver no piece walks, the street stands still and no
    paper falls; countdowns rest while the page is hidden. `npm run check:size` keeps it so. The code stays in one
    piece: splitting it saves 26 KB and would break "Play on one screen" for who loses the internet before the rest has come.

**Part B: the installable app**

- [x] **13.8 Install to the home screen** · M (#178)
  - Build: a manifest and icons, a service worker (opens at once; a game on
    one phone plays without a connection), an Update bar for new versions,
    and Install in the menu (Android's prompt; how-to on an iPhone).
  - How: `client/public/`, `client/src/app/`; the app's name from one place
    (`client/src/name.ts`).
  - Achieve: Chrome finds it installable; offline, a game on one phone plays;
    installed on a real Android phone and iPhone.
  - Done (26 December 2026): `npm run check:app` finds it installable, plays with the server off, and changes to a new version
    three ways. **Not done: installing on a real Android phone and a real iPhone** (part of 13.10's playtest). The icon is
    the browser tab's die until the owner gives another.
- [x] **13.9 Notifications** · M (#179)
  - Build: with permission, a notification for your turn, an offer to you,
    the game starting and your turn clock nearly out, only while the page is
    hidden; tapping opens the game.
  - How: Web Push from the server, which already follows each game for the
    clock (it never decides a rule); one subscription per seat, dropped with
    the seat; VAPID keys as secrets of the Cloudflare Worker.
  - Achieve: server tests with a stand-in sender; a real Android phone and an
    installed iPhone get all four.
  - Done (27 December 2026): `npm run check:notify` turns them on from the waiting room and gets real ones through Google's push
    service: the start, your turn and the last 20 seconds (the offer: server tests). **Not done:** a real Android phone and an
    iPhone (part of 13.10's playtest), and the live server's keys (the owner, README.md, "Deploying", 7).
- [ ] **13.10 Checks and playtest** · S (#180)
  - Build: `check:pr` and CI play on a small phone, sideways, a tablet and the
    phone online join; four people play a whole online game on real phones.
  - Achieve: the owner plays a whole game on a phone and signs it off.
  - Partly done (27 December 2026): the checks play a phone's game at four sizes and turn the phones online. **Left: the
    playtest** on four real phones, with the sheet [docs/PLAYTEST.md](docs/PLAYTEST.md), and the owner's sign-off.
- [ ] **13.11 The Android app** · M *(added 25 December 2026, before Part A was done, at the owner's request)*
  - Build: the game packed inside an Android app with Capacitor. Games with bots need no
    internet; online rooms use the same server as the website. Built on GitHub, which
    sends it to Google Play only when someone runs the workflow by hand.
  - How: [docs/ANDROID.md](docs/ANDROID.md); `client/android/`, `client/src/nativeApp/`, `.github/workflows/android-*.yml`.
  - Achieve: on a real Android phone, a game with bots plays in flight mode and an online game plays
    against the website; a version from the workflow reaches a phone through Google Play's
    Internal testing. (Built; left: an online game on a real phone, and the first upload.)
- [ ] **13.12 The iPhone app** · M *(added 26 December 2026, at the owner's request)*
  - Build: the same page packed inside an iPhone app with Capacitor, like 13.11. GitHub plays it on an
    iPhone simulator and builds it for a real iPhone. TestFlight and the App Store come later: they need a paid Apple account.
  - How: [docs/IOS.md](docs/IOS.md); `client/ios/`, `client/src/nativeApp/`, `.github/workflows/ios-test-build.yml`.
  - Achieve: the simulator tests pass, and on a real iPhone the list in docs/IOS.md, "What to check", works.
    (Built; left: a real iPhone.)

**Phase done when:**
- [ ] A friend opens an invite link on a phone, plays a whole game, and it
  feels like a mobile game; it installs to the home screen and tells them
  when it is their turn.
- [ ] `check:pr` passes with the phone and tablet checks.

## Phase 14: Admin dashboard · L

**Goal:** the owner sees who comes to the game, from which countries, which
games are being played right now, and how games go. A private page at
`/admin`, protected by a secret key. Decided 22 December 2026, and brought up to
date for Cloudflare on 27 December; the plan, the data kept and the privacy
rules are in [docs/ADMIN.md](docs/ADMIN.md), with the design the owner approved.

Rules for every step: stats never change a game (the server only reads rooms
and followed games); a database problem never stops a game; the dashboard's data
never holds an internet address, only the country; the admin page is its
own lazy-loaded chunk, so players never download it; a step that keeps or shows
something new changes the privacy policy in the same pull request, as merging
puts it live.

- [x] **14.1 Admin login and live games** · M
  - Build: the page `/admin` asks for the admin key, then shows **Live now**:
    people connected, rooms waiting, games playing, and a table of rooms
    (code, public or private, waiting or playing, how long, round, and each
    player with colour, name, money, total value and connected, away or
    removed, or a bot). It refreshes every 5 s while it is on the screen.
  - How: the Worker's secret `ADMIN_KEY` (at least 24 characters; without it
    the API answers 404 and the game runs as always). `worker.ts` checks the
    key with `timingSafeEqual` before anything reaches the game server, and
    passes `GET /admin/api/live` on to it; `server/src/admin.ts` makes the
    answer from `RoomStore` and `followed()`. When a game began is saved with its
    room, as is when it was opened. `client/src/admin/` loaded with `React.lazy`; `route.ts` gains
    `{ page: "admin" }`; key kept in `sessionStorage`. The look of the
    design (docs/ADMIN.md, section 7), dark and light, on a phone too; the menu lists only the pages that are built. The policy says that the
    people who run the game can see the open rooms.
  - Achieve: server tests (no key set, too short, missing, wrong, right; the
    live summary of a room with a game in it, also after a restart);
    `check:worker` asks with and without the key; the game's chunks don't
    contain the admin page (build output); checked in a browser with a two-tab game.
  - Built 27 December 2026. The table is a card for each room, as in the design. `check:online` opens
    the page beside its real game and compares the money; `check:worker` tries the key.
- [x] **14.2 The database** · M
  - Build: the server keeps stats in D1, Cloudflare's database, and plays
    exactly as now without one.
  - How: free plan, kept in the EU; the owner makes it before the merge
    (docs/ADMIN.md, section 9). `server/src/stats/`: a `StatsStore` interface
    and its SQL; `worker.ts` gives it D1. The server makes its tables itself,
    from numbered SQL run in order at first use. Writes go through a short queue
    and are dropped with one warning when the database is slow or down, and stop
    at 10,000 rows a day (docs/ADMIN.md, section 3: why). SPEC.md Part 2, B and
    D: a database for stats, still no accounts.
  - Achieve: store tests run the real SQL on Node's own SQLite, and
    `check:worker` on a local D1; a server test with a database that never
    answers still plays a whole game; README says how to make the database.
  - Built 27 December 2026. It counts one thing already, the rooms opened each day (from 14.4), so that
    it can be seen working live. The admin page says how the database is.
- [x] **14.3 Countries** · S
  - Build: the server knows each connection's country, and the live table
    shows a flag and country name for every player.
  - How: Cloudflare sends it (`CF-IPCountry`); `worker.ts` passes it on in a
    header of its own, as it does the address. Unknown is `??`. Kept with the
    connection in memory, and in no message to a player.
  - Achieve: tests with made-up headers (one the visitor wrote, unknown, Tor,
    none); a test that no message to a browser holds a country; on the live
    site, the owner's own country shows.
- [x] **14.4 Visits** · M
  - Build: visitors to the online pages are counted per day, by country,
    device (phone, tablet, computer), first page (home or invite link), website or
    app, and how far they came: opened the page, went into a room, played a game,
    played one to the end, played another. Rooms opened (built in 14.2), rooms closed without a game and why, people
    refused at the door and why, reports by reason, and the most people and
    rooms at once are counted too. Games on one screen open no connection and are not counted.
  - How: `/socket` gains `device` and `page` beside `version`. A visitor is a hash
    of address, browser and a salt made anew each day: nothing is kept in the
    browser, and new and returning visitors are not told apart. When a day is over
    it is added up, each thing on its own, and its hashes and salt are deleted
    (docs/ADMIN.md, section 6). `GET /admin/api/visits?days=`.
  - Achieve: server tests for one row per visitor per day, each step, a restart during the
    day, the adding up and deleting, bad or missing values, too many visits from
    one address; no address anywhere in the database.
- [x] **14.5 Game records** · M
  - Build: every online game is recorded when it starts and when it ends:
    people and bots, their countries, public or private, rounds, length, wait before the
    start, how it ended, whether a bot won, the winner's place and best colour set, removals by
    reason and round, houses, auctions, jail and trades, the numbers of each tile, the dice, money by
    round, characters, the game version, whether players talked, house
    rules. No names, and nothing anyone said.
  - How: in `connections.ts` after `start` and when the game ends. What happened is
    counted then, by playing the game's moves again in parts (docs/ADMIN.md, section 6). A game
    brought back after a restart keeps its record; one with no end after a day, and no room,
    is closed as `lost`. `GET /admin/api/games?days=` and `/admin/api/countries?days=`.
  - Achieve: server tests: a game to a winner, everyone leaving, each
    removal reason, a restart in the middle; the counts equal the events the engine gave
    during play; the record of a full online test game matches what happened; other rooms'
    moves go on while a long game is counted.
- [x] **14.6 Dashboard: overview, visitors and countries** · M
  - Build: the pages **Overview**, **Visitors** and **Countries** of the design, with a period
    picker (today, 7, 30, 90 days, a year) and the change since the period before. The overview
    begins with **Needs attention**.
  - How: plain SVG charts in `client/src/admin/`, no chart library; the map
    from Natural Earth's public-domain 110 m outlines, simplified, in the
    admin chunk only; country names from `Intl.DisplayNames`. The page says what
    the numbers leave out (docs/ADMIN.md, sections 2 and 6).
  - Achieve: screen tests for the sums, empty days, a first period with nothing before it, and
    unknown countries; checked in a browser with filled test data, on a phone too; the admin chunk
    stays under an agreed size.
- [x] **14.7 Dashboard: games and fair play** · M
  - Build: the pages **Games** (with the busy hours, when players leave and what happens in a
    game, why rooms don't start, characters, the latest games) and **Fair play** (bots, going first, colour sets, what a house rule does to the
    length), both narrowed by room, table and bots, and **What stands out** on the overview.
  - How: a win is compared with a fair share; groups with too few games are left out and the page
    says so. What stands out comes from fixed rules, each with the fewest games it needs.
  - Achieve: screen tests for the sums, the fair shares (games of different sizes), too few
    games and each finding; checked in a browser with test data.
- [x] **14.8 Server page and live check** · M
  - Build: the page **Server** (most people and rooms at once, lost connections and how soon players
    were back, how fast the server answers, problems, before and after each version, reports by
    reason, today's limits), and on the overview's **Needs attention** new reports and limits past 80%. `check:browser --admin` plays a game and opens `/admin` in a second
    tab, which must list it with the right players and money; `check:pr` and CI
    run it. The privacy policy is read once more against what is really kept.
  - Achieve: the limits on the page equal the server's own (`MAX_ROOMS`, `MAX_ROWS_A_DAY`); the
    browser check fails when the live table shows the wrong
    money on purpose; on the live site the owner opens the dashboard,
    sees a real game and real countries, and signs it off.

- [x] **14.9 One game, opened up** · M
  - Build: **Open** on a live game shows its board (owners, houses, pieces), whose turn it is, what the
    game waits for and since when, the auction or trade that is on, and what happened last. **Needs
    attention** names a game that has stopped.
  - How: `GET /admin/api/live/<code>` from the game the server follows; the last events are kept in
    memory beside it, not saved. The page words them with `describeEvent`, as the game's log does.
    Nothing on the page can change a game. The policy says that the people who run the game can see
    a live game's board and moves.
  - Achieve: server tests (an auction, a trade, a removed player, a room that closes meanwhile);
    `check:browser --admin` opens the game it plays and finds the same owners and money.
- [x] **14.10 Board page** · M
  - Build: the page **Board**: the 40 tiles coloured by the measure picked, each tile's numbers, the
    table of tiles, the dice, money by round, for any or one number of players.
  - How: sums of the `tiles` of 14.5's records. The tiles stand as in the game (`tilePlacement`).
  - Achieve: tests that the sums of a finished test game equal its events (landings, rent, purchases);
    too few games says so; checked in a browser, on a phone too.
- [x] **14.11 Links for posts** · M
  - Build: the page **Links**: the owner makes a link for each post in a group (`/?ref=fb-a-01`)
    and sees by group and by post how many came, played, and played to the end.
  - How: the home page sends the code with its connection. Only codes the owner made are counted.
    `POST` and `DELETE /admin/api/links`, the only things the dashboard can change. The policy says
    that we count which post a visitor came from.
  - Achieve: server tests (an unknown code, a second link the same day, too long a code, a removed
    link); a visit through a link shows on the page.
- [x] **14.12 Coming back** · M
  - Changed by 9.9: no question of its own any more, players agree with the terms.
  - Build: players are asked once, before their first online game, whether we may count them when they
    come back. The page **Coming back** shows new and returning players, how many play again on day 1, 7
    and 30, by week and by link, and what share said yes.
  - How: docs/ADMIN.md, section 6 (`players`, and the question's words). A yes keeps a random number in
    the browser; the server stores only its hash, joined to nothing else. No is as good for playing.
    The privacy policy gets the choice too: off deletes the number and the row. After 13 months both are
    deleted. The apps ask as the website does. The policy, SPEC.md C5 and Google Play's data form change with it.
  - Achieve: tests that nothing is stored or sent before a yes or after a no; day 1, 7 and 30 on the
    right days, also around midnight UTC; turning it off removes the row; the two buttons fit on a phone;
    the online and phone checks answer the question. Someone with legal knowledge has read it, or the owner
    decides to go on without.

**Phase done when:**
- [ ] The owner opens `/admin` on the live site and sees the games being
  played now, visitors per day, their countries, how games go and whether they are
  fair, kept across server restarts.
- [ ] The owner sees which posts bring players, how many of those who agreed come back, and which tiles earn too much or too little.
- [ ] The dashboard's data holds no internet address, and games play the
  same with the database down.

## Phase 16: Crownmere · L

**Goal:** a host can pick a medieval kingdom as the board, with its own names, £, miniatures and jailer; the rules stay the same.
**Plan:** [docs/CROWNMERE.md](docs/CROWNMERE.md) (names, card texts, pieces, pictures, and what the owner decided on 29 December 2026).
One pull request for each step, each on top of the one before. In the code the theme is `kingdom`. Players can't pick it until it is finished.

- [x] **16.1 The guide** · S (#298)
  - Build: docs/CROWNMERE.md and this phase.
  - Achieve: ✓ its tables match the engine's board, prices and card effects. The owner reads the card texts and answers its section 2.
- [x] **16.2 The money sign** · S (#299)
  - Build: a theme says which sign its money has. Model city and Last Encore keep `$`.
  - How: one more word in `ThemeWords`; `formatMoney` and the engine's messages ask the game's words. The places are in the plan, section 8.
  - As built (29 December 2026): `formatMoney(amount, game)` can't be called without the game, and `npm run check:rules` finds a sign written
    into the code. The engine's refusals now have the comma the screen always had ("You have $1,500").
  - Achieve: ✓ whole random games in a made-up theme with £ never show a `$`: on the screen, in the log, in the engine's messages or in the bots' chat.
- [x] **16.3 The words** · S (#300)
  - Build: sections 3 and 4 of the plan in `shared/src/themes/kingdom.ts`.
  - As built (29 December 2026): the owner said yes to every name and card. The tests play in it by lending its words to Model city, until 16.4
    puts it in `THEMES`. "Fine" is now a theme's word too, so a button says "Pay £50 ransom".
  - Achieve: ✓ whole random games in it show no Model city name, on any screen, in the log or in the engine's messages. That every name fits on its tile is checked with the board (16.4).
- [x] **16.4 The board and its cards** · M (#301)
  - Build: `client/src/themes/kingdom/`: colours, the map in the middle with the new logo, a painting on every place, the corners, the property cards, both decks and the tax cards.
  - How: the theme goes into `THEMES` and `UNFINISHED`. The pictures are cut from the owner's by a script kept with the originals.
  - As built (29 December 2026): the owner's paintings were good enough, so no words-free picture was needed: the names and prices are painted over
    (`cut-board.py`, with the originals). The logo is new, in Cinzel, between the owner's crown and flourishes. A dark plate in the middle holds the turn.
    The pieces, the waiting room's pictures and the van are Model city's until their steps.
  - Achieve: ✓ `npm run check:browser -- --theme kingdom` passes on a computer and a tablet, every word fits, and `npm run check:size` stays within its budgets.
- [x] **16.5 The windows and pages** · M (#302)
  - Build: the 11 approved screens (turn, buy, auction, own place, card, tax, trade, Dungeon, results, setup, loading), the pickers' pictures, and the waiting room's board.
  - As built (29 December 2026): the results stand in two columns on a wide page, with the graph beside the places. The loading page has the map
    in the dark behind it, and its tips and its small game speak the theme's words and money, in every theme. The players' pieces in the pickers came with 16.7.
  - Achieve: ✓ pictures of every screen beside the approved ones ([docs/crownmere/screens.webp](docs/crownmere/screens.webp)); the owner says yes to them in the pull request.
- [x] **16.6 The dice** · S (#303)
  - Build: old bone dice with dark brown pips, and a low, heavy throw (`THROWS`).
  - As built (29 December 2026): the bone's stains, pores and worn edges are one small drawn picture on every face (`bone.py`, with the originals).
  - Achieve: ✓ each number is read at a glance on the navy sea, on a computer and a tablet.
- [ ] **16.7 The pieces** · M (#304)
  - Build: eight miniatures on their bases, repainted in the players' colours, that hop; their coins, and their places on the waiting room's stands.
  - Needs: the owner's pictures of the dragon, warhorse, lion and castle tower (prompts in the plan, section 5).
  - Built so far (29 December 2026): all eight pieces, from the four pictures there are. The red knight, green ranger, orange queen and pink wizard stand in for the four missing ones, so no piece of Model city is left. A new picture takes its place with one command (section 5).
  - Achieve: all eight can be told apart at board size, by shape and by colour.
- [x] **16.8 The jailer** · M (#305)
  - Build: a look says who fetches a player: the van, or here the jailer, with his chain, his sounds and his message.
  - How: the trip stays `policeVan.ts`'s. It asks the look on the screen, so a phone still shows the van.
  - As built (29 December 2026): built before 16.7, which waits for pictures. He takes a little longer than the van, so in this theme a phone's van drives slower too: everyone in a room sees the trip end together.
  - Achieve: ✓ he comes for the tile and for a card, both ways round the board, and pieces step aside. The van is as it was in the other themes.
- [ ] **16.9 Playtest** · S (#306)
  - Build: whole games on a computer, a tablet and a phone, one of them online with 4 people; fix what they show.
  - Achieve: `npm run check:pr` passes with the theme in the pickers.

**Phase done when:**
- [ ] A host picks the theme and a whole online game is played on it, with no name, `$`, picture or police van from another theme left (a phone keeps Model city's pictures).

## Later ideas

- Accounts, and game history for players (the owner's stats: Phase 14)
- Watching a game as a spectator
- Public room list and quick match
- More boards and themes

---

## Rule decisions

These are the defaults we plan to use. The ones marked *setting* can be changed by the room host.

| Rule | Default |
| --- | --- |
| Starting cash | $1500 *(setting)* |
| Players | 2–6 *(setting)* |
| Pass Start | +$200; landing exactly on Start +$300 |
| Income Tax | $200 or 10% (rounded down) of the money received since the end of the player's last turn (also cash received in a trade; not mortgage loans), the player's choice. In a player's first round the starting money counts as received (decided 10 December: it is earned at the start; after the first turn it is an asset, and money held is never taxed). Luxury Tax $100 |
| Holiday | Ends the turn; the player misses their next turn, unless they arrived on doubles (then only the extra roll is lost) |
| Declined property | Goes to auction *(setting)*: bids of at least $2, then at least $2 more than the highest; no bids means the bank keeps it; with auctions on there is no "don't buy" |
| Prices in a set | Each place costs more, and earns more rent, than the one before it; in a set of three the middle one is about halfway *(the owner, 20 December 2026)* |
| Full colour set | Double base rent *(setting)*; still counts if a tile in the set is mortgaged |
| Station rent | $25 / $50 / $100 / $200 for 1 / 2 / 3 / 4 stations owned (mortgaged ones count) |
| Utility rent | 4× dice total with one utility, 10× with both |
| Mortgaged tile | No rent |
| Taxes and fees | Tax, jail fine and card payments go to the bank; optional pot on the Holiday tile *(setting)* |
| Rent while in jail | Owner still collects *(setting)* |
| Jail fine | $50. Paying it (or using a card) ends your turn: you roll next turn. After a 3rd failed roll it must be paid; you stay in jail until it is (sell, mortgage, trade, or go bankrupt), then your turn ends without moving |
| Doubles in jail | Leave jail and move, but no extra roll |
| Three doubles in a row | Go to jail |
| Can't afford a payment | Pay what you have and owe the rest (shown below $0); raise it on your own turn before playing on, by selling houses, mortgaging or trading. Money you receive goes to the debt first. Or declare bankruptcy |
| Bankruptcy | On your own turn. Owing a player: only with nothing left to sell or mortgage, and that player gets your properties (mortgages stay). Otherwise at any time: properties become unowned. Jail cards are cancelled |
| Cards | Picked at random as they are drawn, from the cards of that deck not yet drawn; once all are drawn, a new round starts. A held jail card can't be drawn; used or cancelled, it is back from the next round |
| Winning | The last player left wins, even while owing. No turn or time limit |
| Building | Even building across a set; limit on total houses and hotels: off |
| Mortgage | Get 50% of the price; pay back 55% |
| Selling buildings | Half the house cost |
| Trading | Sent on your own turn; waiting offers don't stop play, and an impossible one is cancelled (from 4.5) |

Idea from a playtest, not decided and not built: Income Tax's 10% would also
count money spent, not only money received. Ask how to combine them first.

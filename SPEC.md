# Spec

Three parts: **1. winning and the end screen**,
**[2. technology and hosting](#part-2-technology-and-hosting)**, and
**[3. the debt warning and end screen](#part-3-step-54-debt-warning-and-end-screen)**.

# Part 1: winning and the end screen

Covers roadmap step **5.3 Winning (engine)** and the winner screen part of
**5.4**. Written 8 December 2026. Needs step 5.2 (bankruptcy).

Items marked **(proposed)** were not decided by the owner; please check them.

## Summary

The game ends when only one player is left. An end screen then shows the
winner, everyone's place, a money and property table, a graph of each player's
estimated chance of winning through the game, and the whole game log.

## Not included

- Turn limit, time limit, or ending by agreement. The roadmap and issue #39
  mention an optional limit: **this spec drops it**, so both need updating.
- Seeing the graph during the game.
- Computer simulation of games to work out chances.
- The debt warning (the rest of 5.4): see Part 3. There are no shortcuts.
- 100 full random games (5.5).
- Online "play again" (Phases 6 and 7).

## 1. Ending the game (`shared/`)

When a bankruptcy leaves one player:

- `status` becomes `"finished"` and `winnerId` is that player.
- A new `gameOver` event `{ winnerId }` follows `wentBankrupt`.
- The turn does **not** pass: no `turnStarted` or `turnSkipped`.
- Waiting trade offers are cancelled.
- No action is accepted any more (`applyAction` already rejects them).

The winner wins even if they still owe the bank or the Holiday pot.

**Places.** The winner is 1st. The others are ranked by when they went out:
the last to go bankrupt is 2nd, the first is last. The state gets
`outOrder: PlayerId[]`, filled by each bankruptcy.

## 2. A player's total value

```
total value = cash
            + price of each tile owned (half if mortgaged)
            + house cost × buildings on each tile (a hotel counts as 5)
            − money the player still owes (proposed)
```

Not counted (proposed): money others owe the player, and jail cards.

## 3. Estimated win chance

No method can know the result of a dice game, so the screen calls this an
**estimate**.

```
strength   = total value + rent power            (never below 0)
win chance = my strength ÷ the strength of all players still in
```

**Rent power (proposed)** is the rent a player can expect in the next 5 laps:

```
rent power = sum over unmortgaged tiles of (rent now) × opponents left × 5 ÷ 7
```

- A player lands on a given tile about once in 7 laps.
- "Rent now" includes houses, the double rent for a full set (if that setting
  is on), and how many stations or utilities are owned. Utilities use a dice
  total of 7. Being in jail is ignored, so the line doesn't jump.
- The number 5 is one named constant, so it can be tuned after playtests.

Rules: a bankrupt player has 0%; the winner ends at 100%; if every strength is
0, the players still in share equally.

*Example, two players:* Ann has $500 and a $200 tile with $25 rent: strength
500 + 200 + 18 = 718. Ben has $1000 and no tiles: strength 1000. Ann 42%,
Ben 58%.

## 4. History for the graph

The state gets `history: { turn: number; chances: number[] }[]`, with one
number (0 to 1) per player, in player order. A point is added:

- when the game is created,
- at the start of every turn,
- when the game ends.

It is in the engine's state (proposed) so that it survives a refresh and
replays the same, also for online players (Part 2). It is made only from
information everyone can see.

## 5. End screen (`client/`)

It opens by itself after the last move has finished playing. From top to bottom:

1. **Winner**: name and colour.
2. **Places**: 1st, 2nd, 3rd, and so on, for every player.
3. **Money and property (final result only)**: for the winner, cash, tiles,
   houses and hotels, and total value. Everyone else shows "Bankrupt".
4. **Win chance graph**: one line per player in their colour. Across: turn
   number. Up: 0 to 100%. A bankrupt player's line drops to 0% and stops.
   Player names are written with the lines, so colour is not the only clue.
   Pointing at or tapping a turn shows each player's percentage.
5. **Game log**: every entry from the first turn (`panels/GameLog.tsx`).

Buttons:

| Button | What it does |
| --- | --- |
| **Play again** | Starts at once: same players, colours and order, same settings, new dice (a `?seed=` in the address still applies) |
| **Change players** | Goes to the setup screen with the names filled in |
| **Look at the board** | Closes the end screen; a **Show results** button opens it again |

After a refresh, a finished game shows the end screen again.

The screen uses only the `LocalGamePlaying` interface, so online play can reuse
it.

## 6. Changes to what is saved

- **Whole log:** remove the 200-entry limit (`MAX_LOG` in `game/log.ts`). A
  long game adds a few hundred KB to browser storage, which is fine. A refresh
  while a move is playing can still lose that move's last entries (proposed:
  accept this).
- **Old saved games:** the state has new fields, so raise `SAVE_VERSION` to 4;
  older saved games are dropped.

## 7. Tests and checks

**Engine**

- The last bankruptcy finishes the game, in both cases (property to a player,
  property to the bank); nothing is accepted afterwards.
- Places are correct with 2 players and with more.
- Total value: mortgaged tile, houses, hotel, debt.
- Win chances: equal at the start, add up to 100%, the example above, 0 for a
  bankrupt player, 100 for the winner.
- History: one point per turn, and the same on replay from the seed.

**Game checker** (`testing/gameCheck.ts`)

- Add the `gameOver` event.
- `finished` is correct only with exactly one player left and a matching
  `winnerId`.
- `outOrder` matches the bankrupt players; each history point adds up to 100%.

**Screen:** places, table rows, graph points and the full log have unit tests;
a whole two-player game is played to the end in a real browser with no console
errors.

As for every step, break each new rule on purpose and see the checks fail.

## Done when

- A game can be played from setup to the end screen in the browser.
- All five parts and all three buttons work, also after a refresh.
- `npm test`, `typecheck`, `build`, `check:rules` and `check:games` pass.

## Order of work

1. **PR 1, step 5.3:** sections 1 to 4, with their tests and checker changes.
2. **PR 2, step 5.4:** sections 5 and 6.

## Notes for later

- **Long games:** with only one way to end, a game can go on for hours.
  "New game" leaves it with no results. Revisit after playtests (9.5).
- **Kick vote (6.7):** removing a player must also end the game if one is left
  (done: a kick is the same removal as any other).
- **Online (6.4, 6.5):** a player who reconnects replays all the moves
  (Part 2), so the whole log and graph can be rebuilt in their browser.

# Part 2: technology and hosting

For the two developers and anyone who joins later. Written 8 December 2026.
**Today** describes the code as it is. **Plan** is not built yet. Items marked
**(proposed)** were not decided by the owner.

## A. In short

| | Where the game runs | Server's job | Hosted online |
| --- | --- | --- | --- |
| **Today** | In the browser (one shared screen) | Connection check only | No |
| **Plan** | In every player's browser, also online | Pass moves, supply random numbers, rooms | Page and server in two places, free |

## B. Technologies (today)

| Part | Folder | Uses |
| --- | --- | --- |
| Game rules | `shared/` | TypeScript only: no browser or server code |
| Web page | `client/` | React, built with Vite |
| Server | `server/` | Node.js, Express, Socket.IO |
| Tests | | Vitest, and a checker that plays whole random games |
| Project | | npm workspaces, Node 24, GitHub, GitHub Actions |

- The browser runs the rules and saves the game in its own storage
  (`localStorage`). No database and no accounts. *Planned (Phase 14,
  [docs/ADMIN.md](docs/ADMIN.md)):* a Postgres database (Neon, free) for the
  owner's stats only: visits by country and anonymous game records. Still no
  accounts, and games never depend on it.
- The server answers `/health` and a `ping`. One-screen play works without it.
- Locally: `npm run dev` starts the page (port 5173) and server (port 3001).
- Every change goes through a pull request; checks must pass before merging.

How the code works inside is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## C. Online play (plan)

### The decision

**Every browser runs the game. The server never decides the rules.**

(Changed 10 December, step 6.6, decided by the owner: the server **follows**
each game, applying every move to its own copy, only to know whom the game
waits for, for the turn clock, and when an auction runs out. It never refuses
or changes a move because of it.)

1. A player's browser sends a move to the server.
2. The server adds who sent it (from the connection, not from the message), a
   number giving its order, and a fresh random value.
3. The server sends it to everyone in the room, including the sender.
4. Every browser applies the moves in order with `applyAction`. The same moves
   and random values give the same game everywhere. A move that breaks a rule
   is rejected by every browser, so it changes nothing.

One-screen play stays, running in one browser as today.

### What this changes in the rules code

- **Dice (proposed):** today they come from a seed stored in the state. Online,
  every browser would know it and could predict rolls. Instead, each move that
  needs chance uses the random value the server attached to it.
- **Cards (decided by the owner):** today the decks are shuffled at the start,
  so every browser would know the next card. Instead, a card is picked at the
  moment it is drawn, from the cards not yet drawn in that deck; when all are
  drawn, start again.
  - A jail card a player holds can't be drawn. Once used or cancelled it
    counts as already drawn, so it returns in the next round (proposed).
  - One-screen play uses the same rule, so there is only one set of rules
    (proposed). There the pick comes from the game's own seed.
  - **Built** before step 6.3, as above, with the two proposals taken.

With these two changes the game has no secrets to hide.

### What the server keeps

Only for running rooms, in memory, deleted when the room closes:

- room code, player nicknames and seats,
- game settings and game version,
- the list of moves with their random values.

No accounts and no game history. A player who refreshes gets the list and
replays it. Saved history and other extras may come later as a paid **plus
plan**; that is not part of this spec.

### If the server restarts

The free server can restart at any time and then forgets everything. So each
browser also keeps its room's moves (proposed). After a restart, players
reconnect with the room code, one browser sends the moves back, and the others
check that they match their own copy. If they don't match, the game ends.
**Built in 6.5:** each browser sends its copy; the server compares them (it
only compares, it runs no rules), keeps the longest list when one copy just
lacks the last moves, and ends the game if two differ. Open: a browser could
send made-up moves when it is the first back (see ROADMAP 6.5).

All players in a room must have the same game version; an older page is asked
to reload.

## C2. Rooms, joining and leaving (plan)

Decided by the owner on 10 December 2026, except where marked **(proposed)**.

### Rooms

- A player creates a room and becomes its **host**. The server makes a room
  code and a share link that contains it.
- The host chooses **public** or **private**, and the **maximum number of
  players** (2 to 6, the engine's limits `MIN_PLAYERS` and `MAX_PLAYERS`).
- **Public room:** listed in the lobby; anyone can join until the host
  starts the game.
- **Private room:** not listed. Only people with the share link or the room
  code can find it. Because the code is the only protection, it must be hard
  to guess, and the server must limit wrong guesses (proposed: 6 characters,
  and a limit per connection). **Built in 6.1b:** 6 letters (public rooms
  keep 4), and 10 wrong codes a minute per connection.
- **Nobody can join after the host starts the game.**
- **Watching:** anyone who can see a room (from the lobby, or with the link or
  code for a private room) can watch. Watchers only see the game and cannot
  send moves. A game has no secrets, so a watcher sees what a player sees.
  **(proposed:** a started public room stays in the lobby marked "in
  progress, watch"; built in 6.1b: the room list gives started public rooms
  after the open ones).
- If the host leaves, the host's role passes to the next player in the room
  (proposed).
- A player who refreshes or loses the connection comes back as the same player
  using a secret token kept in their browser. Nobody else can take the seat.

### Leaving and waiting

The server keeps all the timers: it sees the connections, and a browser's own
clock can't be trusted. When a timer ends, the server sends an ordinary move
(leave, kick, timeout) like any other, so every browser removes the player at
the same point. These are new engine actions.

**A player who is removed** loses their seat and all property goes back to the
bank, unowned (not to auction; proposed), as in bankruptcy to the bank. If one
player is left, that player wins.

| Case | What happens |
| --- | --- |
| Presses "Leave game" | Removed at once. The button shows only once the player is out of the game (11.3); before that they declare bankruptcy, or close the page. |
| Closes the tab, refreshes or loses connection | Counts as a connection problem (a browser can't tell a closed tab from a lost connection), so the wait below applies. |
| Not playing on their own turn | At 30 s the **Kick** button appears for the others. Everyone else must agree. |
| Connection lost | The player has 30 s to return. Another player may press **+1 minute**. |
| Back after a lost connection | The player has 30 s to make their move. |

Rules for the clock, which only runs on the current player's turn:

1. **The total time a player is not playing can never pass 90 seconds** (idle
   time and connection problems together). At 90 s the player is removed, whatever
   else is happening.
2. **+1 minute:** one player pressing it is enough. Two players pressing it
   together still give 1 minute, not 2. It is only offered when the player
   was idle for less than 30 s before the connection was lost; if they had
   been idle longer, they get the 30 s and no more. The minute never goes
   past the 90 s total.
3. A player gets the +1 minute once in a turn. If they play, and drop again
   in a later turn, they can be given another.
4. Time not playing starts again at 0 on each new turn.

Examples:

- Idle 20 s, then the connection is lost: 30 s to return, others may add 1
  minute. If the player returns they have 30 s to move.
- Idle 40 s, then the connection is lost: 30 s to return, no extra minute.
- Connected but idle for 90 s: removed. Kick was visible from 30 s.

### What everyone sees

- **Connection icon:** while a player has a connection problem, their card in
  the player panel shows a clear "connection lost" icon (for example a wifi
  symbol with a line through it), and the card is dimmed. It goes away when
  the player is back. The icon needs a text label for screen readers and a
  tooltip such as "Red has lost the connection".
- **Countdown:** next to the icon, the seconds left before the player is
  removed (the 30 s, or less if the 90 s total comes first). The **+1 minute**
  button sits there too, for the other players, only when it is allowed.
- **Idle player:** after 30 s without a move, the card shows the **Kick**
  button, with how many players have agreed so far. *(Built in 6.7: the server
  opens the vote at 30 s with its own move `openKick`; each other player's
  vote is the move `voteKick`; when every other player still in the game has
  voted, the engine removes the player (reason `kicked`). A move of the
  player's own, or the end of their turn, closes the vote; a vote that isn't
  unanimous removes nobody. A player who lost the connection has the shorter
  wait of their own and is not offered a kick. The host role passes to the
  next player still in the game when the host is removed.)*
- **Removed player:** the log says why (left, not back in time, not playing,
  kicked).
- The icon shows the server's view of the connection (proposed): the browser
  of the player who lost it can't report it, and the others only learn it from
  the server.

**Open:** a player who is not on turn and loses connection. Proposed: nothing
happens until their turn, and the same clock then applies (a debtor or a
player in an auction also needs to answer; see open question 1 in G).
**Built in 6.6 as proposed:** the clock times only the player the game waits
for (the current player; nobody in an auction, which ends by itself). A debt
is paid on the debtor's own turn, so it is covered. Also proposed and built:
an allowed move by the player starts their count again.

### Bots in a room (12.6)

The server never decides rules for bots: it adds seats, picks names, and checks
who may speak for a bot. The plan is in docs/BOTS.md, section 8.

- The host adds a bot before the start (`room:addBot`) or removes it
  (`room:removeBot`). A bot has a seat (`Seat.bot`) with a random name and the
  first free colour, but no connection and no token. The host role never passes
  to a bot, and a room with only bots left closes.
- One person's browser plays for all the bots: the **bot runner**
  (`Room.botRunner`; the host at first). Its moves for a bot are `game:move` (and
  `offer:looking`) with `as` set to the bot's id; the server accepts `as` only
  from the current runner and only for a bot seat of that room (`not-allowed`
  otherwise), then sends the move with `playerId` set to the bot. Every browser
  applies it like any other move, so the dice are still the server's.
- When the runner leaves or loses the connection, the longest-seated connected
  person becomes the runner (`room:updated`). It does not go back when the
  first runner returns, and a late move from the old runner is refused.
- A **public** room fills itself (`botFill` in `connections.ts`): when no person
  joins for a random 20 to 60 s, a bot joins, then one more every 5 to 25 s until
  the room is full or the host starts. A person joining (or coming back) starts
  the first wait again; nothing is added while nobody is connected. A person who
  arrives when the room is full takes the most recently added bot's seat. Private
  rooms never fill.
- A bot's chat line is `chat:send` with `as`, accepted only from the runner (the
  lines themselves are in `shared/src/bots/chat.ts`; bots send no voice messages).
- The turn clock treats a bot like any player. Bots agree to a kick vote
  (`voteKick`) once a person has voted, or a room with a bot could never kick an
  idle person. Bots alone never kick: a person playing only against bots has the
  whole 90 s.

## D. Hosting (decided 11 December 2026, issue #63)

| Part | Service | Cost |
| --- | --- | --- |
| Web page | Cloudflare Pages | Free |
| Server | Render, free web service | Free |

**The page and the server are hosted apart**, not the server serving the page.
Decided because Render's free server sleeps: with the page on Cloudflare, the
home page, the one-screen game and the "waking up" note load at once while the
server wakes; with one service, nothing would show for about a minute. The
price: two settings to keep right and two deploys per release (below). If we
move to a server that never sleeps, serving the page from it becomes the
simpler choice again.

Region (proposed): Frankfurt, a middle point for players worldwide. Render also
offers Singapore and three places in the USA. The web address is the free one
each service gives; a custom domain costs money.

### Settings (built in 9.1)

| Where | Setting | When | Example |
| --- | --- | --- | --- |
| Render (server) | `CLIENT_ORIGIN`: the page addresses allowed to connect, separated by commas, no path | when it starts | `https://boardgame.pages.dev` |
| Render (server) | `MOVE_KEY` (below) | when it starts | long random text |
| Render (server) | `PORT` | Render sets it | |
| Cloudflare Pages (page) | `VITE_GAME_SERVER_URL`: the server's address, no path | **when the page is built**: a change needs a new build | `https://boardgame-server.onrender.com` |

A wrong `CLIENT_ORIGIN` stops the server at start (not an address, or has a
path); one that names another page makes the browser refuse to connect, and
the page says it is waking up, then that it can't reach the server. `CLIENT_ORIGIN`
is the browser's cross-site rule, not a lock: a program can connect from
anywhere, and the server's own checks (6.9) keep games safe. `/health`
answers `{ ok, version }`.

Deploy both from the **same commit**: a page and server of different game
versions can't play together, and the page asks to reload ("A new version is
out") until both are out.

Room links (`/room/CODE`) need the page host to answer with `index.html`.
Cloudflare Pages does this by itself for a site with no top-level `404.html`
([Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/)):
keep the page without one.

### Sleeping server (built in 9.1)

Render's free server sleeps after 15 minutes with no traffic and takes about a
minute to wake. A game in progress never lets it sleep: Render counts
WebSocket messages as traffic, and Socket.IO's heartbeat sends one every 25 s
from every open page. Only the first visitor after a quiet spell waits.

- **The page wakes it at once.** It connects as it loads (not only for online
  play, as first proposed): the server wakes while the player types their
  name. Connecting only for online play would not save hours worth having: one
  service can't use more than about 744 of the 750 a month.
- **The page says so.** Without a connection, it says "Connecting…" for 3 s,
  then "Waking up the game server: this can take up to a minute" under a
  usable page (the server buttons wait), and the "Can't reach the game
  server" screen only after 2 minutes (`serverWait` in
  `client/src/game/problems.ts`).
- **A ping keeps it awake in playing hours.** `.github/workflows/keep-awake.yml`
  calls `/health` every 12 minutes in the playing hours, once the repository
  variable `KEEP_AWAKE_URL` holds the server's address. The hours are the
  repository variables `KEEP_AWAKE_START` and `KEEP_AWAKE_END` (UTC; unset:
  13 and 19). Not all day: the repository is private, so each run costs at
  least one of the monthly Actions minutes (2,000 on GitHub Free, shared with
  CI, which used about 670 from 11 November to 11 December): 6 hours a day is
  about 930 minutes a month, each hour more about 155. GitHub can't read
  variables in a schedule, so it is scheduled all day and the job skips
  itself outside the hours (a skipped job costs nothing). GitHub runs it only
  from `main`, sometimes late (a ping over 15 minutes late lets the server
  sleep), and emails about failed runs, which tells us when the server is
  down (9.4).

The server also needs a secret `MOVE_KEY` (any long random text, at least 16
characters, the same on every start; on Render an environment variable). It
signs every move and derives each seat's token, so that after a restart a game
is restored only from copies this server made (ROADMAP 6.9). Without it the
server starts, and warns that copies are trusted as they are (as in
development).

### Free plan limits (official pages, checked 8 December 2026)

- Render: sleeps after 15 minutes without traffic; waking takes about a minute;
  750 hours a month, after which free services stop until the next month; may
  restart at any time; 512 MB memory.
  **Render says not to use free services for production.** We accept this risk
  at the start.
- Cloudflare Pages: 500 builds a month, 20,000 files, 25 MiB per file.

Sources: [Render free](https://render.com/docs/free),
[Render pricing](https://render.com/pricing),
[Render regions](https://render.com/docs/regions),
[Pages limits](https://developers.cloudflare.com/pages/platform/limits/),
[Pages previews](https://developers.cloudflare.com/pages/configuration/preview-deployments/).

### When to pay

The goal is many players, but how many the free server can hold is **not
measured**. Do a load test before inviting the public (proposed). Move to a
paid server ($7 a month) when any of these happens (proposed):

- the 750 hours are close to running out,
- players often wait for the server to wake,
- moves are slow or the server restarts under load.

The $7 server does not sleep, but has the same 512 MB memory; if memory is the
problem, a bigger one is needed.

## E. Testing and releasing (plan)

### Test link before merging

Each pull request gets its own test address for the page (Cloudflare Pages does
this by itself). Check the changed parts there, then merge. *Not now (since 23
December 2026):* Cloudflare no longer builds from the repository (moved to
Komn-Labs), and GitHub Actions uploads only `main` (README, Deploying), so pull
requests have no test address until one is added.

- These test addresses are **public** to anyone who has them.
- A test page needs a test server, never the live one: a test page with
  changed rules has another game version, and the live server's players would
  meet test games. A second free Render service shares the same 750 hours.
  The live server is awake only in playing hours and while people play, so a
  test server that sleeps when unused fits for now; **open:** whether to keep
  one, or test server changes on your own computer until we pay (proposed).
  Render's own pull request previews are extra services too, and also count.

### Releasing to players

**Until the public launch (decided 16 December 2026): merging updates the live
game.** Both services deploy by themselves from `main` (the page through GitHub
Actions since 23 December 2026; README, Deploying), which is simplest while
only we and friends play. What it costs:

- The two deploys don't finish together. If `shared/` changed, a page and server
  of different versions meet for a few minutes, and players are asked to reload.
- The server restarts, so online games are interrupted. They come back from the
  players' browsers (6.5), but a change to the rules or saved data may end them.
  Don't merge during a game.
- If one deploy fails, the versions can stay different: check both after a merge.

**From the public launch:** merging does **not** update the live game. A
developer releases by hand (proposed: a "Release" button in GitHub Actions, with
automatic live deploys turned off in both services):

1. Choose the minutes and write the message, including what is new.
2. Players online see the message with a countdown.
3. Online play pauses; no moves and no new rooms.
4. The new page and server are published.
5. Players reload and continue the same game.

If the new version can't continue old games (the rules or saved data changed),
the message must say that running games will end.

Sending a message or pausing needs a secret key kept in the server's settings,
never in the code. One-screen games are not paused (proposed); a reload gets
the new version.

## F. What this changes in the project

Nothing below is edited yet.

| Where | Change |
| --- | --- |
| Roadmap 6.3 "Server runs the game" | Becomes "Server passes moves" |
| Roadmap 6.2, 6.5, 6.9 | Move messages; rejoin by replaying moves; server checks message shape, size and rate, browsers check rules |
| Card rules (`shared/`) | Pick a card when it is drawn instead of keeping a shuffled deck; update tests and the game checker (proposed: before 6.3) |
| Roadmap 6.7 | Kicking a player must be a move in the list, with a new engine action |
| Roadmap Phase 9 | Test links, hand release, update message and pause |
| `CLAUDE.md` rule 5 and `docs/ARCHITECTURE.md` | "The server strips `rng` and `decks`" no longer applies |
| Issues for Phases 6 and 9 | Same changes. **Tell Ravimal before they start Phase 6** |

## G. Open questions

1. ~~**Timers:** who ends an auction after 10 seconds, or skips an idle
   player?~~ **Decided in 6.6:** the server keeps both timers and sends
   `closeAuction` and `removePlayer` itself; players can't send them.
2. Is a test server needed before we pay?
3. What goes in the plus plan, and when?

## H. Done when

- Two or more computers play one whole game, with the server deciding no rules.
- All browsers show the same game after every move (an automatic test).
- A refresh and a server restart both let the game continue.
- A release shows the message, pauses, and games continue afterwards.
- A new developer can run and release the game using only the project's files.

# Part 3: step 5.4, debt warning and end screen

Written after 5.3 was built. It adds to Part 1, sections 5 and 6, which stay as
they are. Items marked **(proposed)** were not decided by the owner.

## A. Summary

Step 5.4 has three pieces:

1. New jail rules from a playtest (the only change to the rules).
2. A player who owes sees clearly why they can't play on.
3. A full end screen when the game is won.

## A2. Jail rules (changed after a playtest)

| Situation | Result |
| --- | --- |
| Pay $50 or use a card | Leave jail; the turn passes. Roll next turn |
| Third failed roll, with $50 | Pay, leave; the turn passes without moving |
| Third failed roll, without $50 | Stay in jail and owe the rest: sell, mortgage, trade, or go bankrupt. Once paid, leave; the turn passes without moving |
| Roll doubles | Unchanged: leave and move |

Holiday is unchanged: one turn is missed.

## B. Debt warning

### What does not happen

- **No pop-up** when a player starts to owe.
- **No shortcuts:** no list of things to sell, no "choose for me" button.
- **No message** when the debt starts on another player's turn. Their money
  shows below $0 with who they owe, as now.

### On the debtor's turn

The buttons that play on (Roll dice, End turn and the jail buttons) **stay
visible but faded**. Pressing one, or pressing Space, does not
play it. Instead:

- the player's negative money flashes and shakes,
- a line says how much is owed, to whom, and what they can do, for example
  "You owe $300 to Blue. Sell houses, mortgage, trade, or declare bankruptcy."

The line is also shown before anything is pressed, as now.

### Raising the money

The same way as at any other time:

| Choice | How |
| --- | --- |
| Sell a house or hotel | Click the property, then Sell |
| Mortgage | Click the property, then Mortgage |
| Sell a property to a player | The Trade button on that player's card |
| Declare bankruptcy | The button over the players |

The bank does **not** buy properties back. When the money is raised it pays the
debt at once and the faded buttons work again.

### Declare bankruptcy

- Always in sight for a player still in the game; **faded** while it isn't allowed
  (another player's turn, or a debt to a player with something left to sell).
- Pressing it too early shows the engine's reason, for example "You owe Blue:
  sell your houses and mortgage your tiles first".
- When allowed, it asks "are you sure?" first, as now.

### Notes for building

- A faded button can still be pressed, so that it can explain itself: mark it
  `aria-disabled`, not `disabled` (proposed).
- The screen must not decide rules. Reasons come from `actionRejection`. To
  know which buttons to fade, ask `availableActions` what would be possible
  with no debts (proposed).
- With "reduce motion" set, show a red outline instead of shaking (proposed).

## C. End screen

Contents and buttons are in Part 1, section 5. In addition:

- It is a **full page** that takes the place of the board.
- It opens after the last move has finished playing.
- **Confetti and a short winning sound** when the game is won. No sound when
  Sound is off.
- Confetti and sound happen once: not after a refresh or when the results are
  opened again (proposed). No confetti with "reduce motion" (proposed).
- **Look at the board** shows the board as the game ended, with a **Show
  results** button.
- The log is newest first, as the log component does now (proposed).
- The graph is drawn without a chart library (proposed).

Small fixes that belong here (proposed):

- The winner's card says "Winner" instead of "Turn".
- "New game" on a finished game doesn't ask "the current game will be lost".

## D. Not included

- Phone layout and other polish (Phase 8).
- Online "play again" (Phases 6 and 7).
- 100 full random games (5.5).

## E. Tests and done when

- Unit tests for: which buttons are faded and their reasons, the debt line, the
  places, the table rows, the graph points, and a log longer than 200 entries.
- Break each on purpose and see a test fail.
- In a real browser, with no console errors:
  - a debtor presses Roll: nothing is rolled and the money flashes;
  - they raise the money and can roll again;
  - a game ends on the end screen, and all three buttons work, also after a
    refresh.
- `npm test`, `typecheck`, `build`, `check:rules` and `check:games` pass.

When building, update the roadmap's step 5.4 and issue #40: both still mention
sell and mortgage shortcuts.

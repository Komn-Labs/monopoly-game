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
| **Plan** | In every player's browser, also online | Pass moves, supply random numbers, rooms | Page and server in one Cloudflare Worker, free |

## B. Technologies (today)

| Part | Folder | Uses |
| --- | --- | --- |
| Game rules | `shared/` | TypeScript only: no browser or server code |
| Web page | `client/` | React, built with Vite |
| Server | `server/` | Cloudflare Worker with a Durable Object, WebSockets |
| Tests | | Vitest, and a checker that plays whole random games |
| Project | | npm workspaces, Node 24, GitHub, GitHub Actions |

- The browser runs the rules and saves the game in its own storage
  (`localStorage`). No accounts. A database (Cloudflare's D1, free, since 14.2) holds the
  owner's stats only ([docs/ADMIN.md](docs/ADMIN.md)): how many rooms are opened a day;
  *planned:* visits by country and game records without names. Games never depend on it.
- The server answers `/health` and a `ping`. One-screen play works without it.
- Locally: `npm run dev` starts the page (port 5173) and server (port 3001).
- Every change goes through a pull request; checks must pass before merging.

How the code works inside is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## C. Online play (plan)

### The decision

**Every browser runs the game. The server never decides the rules.**

(Changed 10 December, step 6.6, decided by the owner: the server **follows**
each game, applying every move to its own copy, only to know whom the game
waits for, for the turn clock, and when an auction runs out.)

(Changed again 26 December, issue #243: a move the **engine** refuses on that copy
is answered to its sender, and isn't put in the list. Until then everyone was sent
it and refused it themselves, so one player could fill a game's list, and its saved
space, with moves that did nothing. The server still has no rules of its own: it
runs the same engine, in the same version, on the same moves, so it refuses exactly
what every browser would.)

1. A player's browser sends a move to the server.
2. The server adds who sent it (from the connection, not from the message), a
   number giving its order, and a fresh random value.
3. The server sends it to everyone in the room, including the sender.
4. Every browser applies the moves in order with `applyAction`. The same moves
   and random values give the same game everywhere. A move that breaks a rule
   never gets that far: the engine refuses it on the server's copy.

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

Only for open rooms, in memory and saved in the server's storage, deleted when
the room closes:

- room code, player nicknames, seats and their secret tokens,
- the house rules, and how the game began,
- the list of moves with their random values,
- when the room was opened and its game began,
- the last 50 chat messages. Voice recordings are in memory only.

A room whose players all disappear closes after 10 minutes. If the server has
gone to sleep before that, it is deleted when the server next starts.

No accounts and no game history. A player who refreshes gets the list and
replays it. Saved history and other extras may come later as a paid **plus
plan**; that is not part of this spec.

### If the server restarts

The server restarts with every deployment, and Cloudflare may restart it at any
time. **Built in 9.7:** it opens the saved rooms again, with everyone away, and
the pages come back to their seats by themselves:

- A room not yet started keeps a seat for 3 minutes (30 s after an ordinary lost
  connection, or 3 minutes too for a player who turned notifications on, 13.9, but
  not the host, for whom the others wait), as
  a new version of the game asks players to reload first.
- The turn clock of a game starts when the first player is back.
- Older voice messages have lost their sound.
- Coming back needs the page: its tab keeps the seat's token, also over a reload.
  A closed tab has lost it (as before).
- A game goes on under the new version's rules: its moves are played again from
  the start. A change to the rules can so change it, or end it.

**If something couldn't be saved** (D, the limits), the game goes on in memory, and
the browsers' own copies are the way back, as before 9.7 (6.5): a browser that has
more moves than the server sends its copy; the server keeps the longest list when
one copy just lacks the last moves, and ends the game if two differ. With
`MOVE_KEY` only copies this server made are accepted (6.9).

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
  keep 4), and 10 wrong codes a minute per connection. **Since issue #243** also
  over all connections from one internet address, as a new connection costs nothing:
  30 at once, then 10 a minute (`server/src/addresses.ts`). An IPv6 address counts
  by its /56, about what one home gets, and by its /48, which may do twice as much.
  Coming back with the seat's token never counts as a wrong code, even after a
  restart that lost the room, so a stranger on the same network can't cost anyone
  their seat. If the server has no space for a page's copy of the game, the page
  tries again every ten seconds for two minutes and says so; the player can go to
  the home page meanwhile, which offers the seat again. While someone uses up a network's
  wrong codes, others on it can't join or watch by code: they wait, or use another
  network.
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

## C3. Live chat (built 24 December 2026, step 8.9)

Players in a room can talk to each other as on a phone call, before and during
the game: **Join live chat** in the chat, then **Mute** and **Leave call**. Voice
messages stay for everyone else.

- **Players only.** A watcher sees who is in it, but can't join or hear it. Bots
  are never in it.
- **The voices never go through our server.** Each browser sends its voice to
  every other one in the call (WebRTC; at most five others). The server says who
  is in it (`call:members`) and passes on how two browsers can reach each other
  (`call:signal`), only between two in the same call. Nothing of it is saved.
- **The microphone** is on only from Join until Leave call, leaving the room or
  closing the page. A reload ends the call for that player. After a lost
  connection or a server restart the page joins again by itself, still muted if
  it was.
- **The relay** (Cloudflare Realtime TURN) carries the voices of browsers that
  can't connect directly. The server asks Cloudflare for a name and password that
  work for 12 hours, and gives the same one out for an hour (`server/src/relay.ts`).
- **Public rooms use only the relay.** Browsers that connect directly can see each
  other's internet address: fine between friends in a private room, not between
  strangers. Without the relay a public room has no live chat.
- **Cost** (official pages, 24 December 2026): 1,000 GB a month are free, then
  $0.05 per GB, for what the relay sends out. A voice is at most 32 kbit/s, so a
  call of four with everything through the relay is roughly 0.3 GB an hour.
  Removing the key from the Worker turns the relay off.

## C4. Blocking and reporting (built 25 December 2026, step 8.10)

In public rooms strangers write and talk to each other, and Google Play asks for
both of these in the app. They are in the chat: the flag on another person's
message, and **Block or report a player** under the box to write in. Watchers have
them too. Bots can't be blocked or reported.

- **Blocking is only for the one who blocks.** Their browser no longer shows the
  player's messages, written or spoken, and no longer plays their voice in the live
  chat. The server isn't told, and nobody else is. It can be undone, and it is kept
  in the browser for a reload (`client/src/game/blocked.ts`). There are no accounts:
  a player is known by their seat, so someone who leaves a room before the start and
  joins again is a new player.
- **A report goes to the people who run the game**, as a message in their private
  Discord channel through a webhook (`server/src/reports.ts`, the Worker's secret
  `REPORT_WEBHOOK_URL`). The player hears that it was sent only once Discord has it.
- **What is in it:** the reason, both names, the room's code, and the reported
  player's last 10 written messages, with a mark on the reported one. The window says
  so before it is sent. The messages come from the server's own chat, so nobody can
  make up what another said. A voice message is only named: its sound isn't sent.
- **What is kept:** nothing on our server or in its logs, but that it was sent, in
  memory for 10 minutes. Discord keeps the message
  until someone deletes it: **delete a report when it is dealt with, and after 30
  days at the latest.**
- **Limits**, so that one person can't fill the channel or keep real reports out of it:
  three at once from one connection, then one a minute; five that arrive at once from one
  internet address, then one a minute, however often it reconnects, and the same again
  from people watching there; 20 a minute for the whole game, at most 10 of them from
  people watching. Someone with many addresses can still use those up: the server's log
  then says that reports are refused, and the window gives our email address with every
  report that didn't arrive. **The same report again** within 10 minutes (the same
  person, player and reason, and nothing written since) is answered as sent, without
  sending it: the team has just had it. A report is still only somebody's word: the team
  judges it by the messages in it, which nobody can make up.
- **Not built:** removing or banning a player from the outside (that needs the admin
  page, Phase 14, and some way to know a player again).

## C5. Privacy policy and terms of use (built 26 December 2026, step 9.8)

`/privacy` and `/terms` say in plain words what the game does with players' data,
and its rules. Google Play asks for both, and for the terms to be accepted before
players can write to each other. Links stand at the foot of the home and invite pages.

- **Who:** Komn Labs, Sri Lanka, support@komnlabs.com. **Youngest age online:** 13.
- **Agreeing:** asked once in each browser, before a player's first online game
  (Play, Create a room, Join, Go back to your game), in one window with one button,
  **Agree and play** (since 9.9; before that a box to tick and a second window). It names
  all it agrees to: the terms, the policy, being 13 or older, and that we count the player
  when they come back (`client/src/game/counted.ts`, [docs/ADMIN.md](docs/ADMIN.md), section 6),
  which can be turned off in the policy. Watching and a game on one screen don't ask. There are no accounts, so
  only the browser knows it (`client/src/game/terms.ts`); only a new `TERMS_VERSION`
  asks everyone again.
- **The texts must stay true** (`client/src/screens/LegalText.tsx`). What they
  rest on, so change them together:

  | What | Kept | Where |
  | --- | --- | --- |
  | Names, seats, moves, the last 50 written messages | Until the room closes: its last player leaves, or 10 minutes with nobody connected | C, "What the server keeps" |
  | The same, after the room closed | Up to 30 days in Cloudflare's own restore history of a Durable Object, which can't be turned off | Cloudflare's documentation |
  | The last 10 voice messages | In memory only | C |
  | Open rooms, seen by the people who run the game: codes, names, who is connected, and the game: its board, money and the last 60 events. No messages | Not kept beyond the room: only shown while it is open | The admin page, steps 14.1 and 14.9 (`server/src/admin.ts`) |
  | A player's country, for the same people; no player is told another's | In the game server's memory only, until the room closes (`server/src/countries.ts`) | Step 14.3 |
  | Counts for each day: rooms opened, why some closed without a game, why people couldn't join one, reports by reason, the most people and rooms at once, how soon lost players were back, how long answers took, and problems by kind and game version (a page that crashes while it is online says only that it did); nothing about who | For good, in the stats database (D1, in the EU) | Steps 14.2, 14.4 and 14.8 (`server/src/stats/`) |
  | A visitor of the day: a hash of address, browser and the day's salt, with the country, device, first page, website or app, hour, how far they came, and the code of our own post whose link they came by (`?ref=`, only one we made) | Until the day is added up: at the first visit, or look at the admin page, from 03:00 UTC on. Then only totals, for good. D1's own restore history: 7 days | Step 14.4 (`server/src/stats/visits.ts`) |
  | A record of each online game: times, how it ended, how many people and bots, their countries and characters in alphabetical order, house rules, what happened on the board, why players left, whether they talked. No names, room code or words | For good, in the stats database | Step 14.5 (`server/src/stats/games.ts`, `retell.ts`) |
  | Only of players who agreed with the terms since 9.9, or said yes before, and didn't turn it off: a hash of a random number in their browser, the first and last day they played, whether they played 1, 7 and 30 days after the first, and the code of our post they came by on the first. Joined to nothing else | Until they turn it off in the policy, 13 months at most. New and returning players per day, as totals, for good. D1's own restore history: 7 days | Step 14.12 (`server/src/stats/players.ts`) |
  | The live chat | Never; a private room can connect browsers directly | C3 |
  | Internet address, scrambled, for the limits per address | In the game server's memory only, until it restarts at the latest: never saved, logged or sent (`server/src/addresses.ts`) | C2, D |
  | Internet address, browser type | Cloudflare's logs for the Worker, 7 days at most | `observability` in `wrangler.jsonc` |
  | Reports | In Discord, 30 days at most: the team deletes them by hand | C4 |
  | The address for notifications (13.9), only if the player turned them on | In memory only, with the seat: until it is given up, or the server restarts | `server/src/notices.ts` |
  | A notification: the room's code, and for an offer the name of who made it | Encrypted for the player's browser; its push service (Google, Apple, Mozilla or Microsoft) holds it for 90 s at most | `server/src/push.ts` |
  | The game's own pages and pictures (13.8) | In the browser, until the next version | `CacheStorage` (`client/src/app/kept.ts`) |
  | Player name, sound, vibration, notifications on or off, saved game, seat, blocked players, terms, whether they are counted and (while they are, 13 months) its random number, best score | In the browser | `localStorage`, `sessionStorage` |

  The admin dashboard (Phase 14) counts visits and countries: each of its steps changes
  the policy with what it adds (docs/ADMIN.md, section 11).
- **Not done:** someone with legal knowledge has not read them yet.

## D. Hosting (decided 24 December 2026; before that Cloudflare Pages and Render, issue #63)

**The page and the server are one Cloudflare Worker**, on the free plan, at one
address (https://spinit.komnlabs.com):

| Address | What answers |
| --- | --- |
| `/socket` | The Worker passes the live connection (a WebSocket) to the game server, one Durable Object |
| `/health` | The Worker: `{ ok, version }` |
| `/admin/api/…` | The Worker, only with the secret `ADMIN_KEY`; then the game server says which rooms are open, and the Worker itself reads the numbers of the past days ([docs/ADMIN.md](docs/ADMIN.md)) |
| anything else | The page's files, without running the Worker. An address that isn't a file (`/room/CODE`, `/privacy`) gets the page from the Worker, a room link with an invitation for WhatsApp and the like to show (`room.html`, `client/src/linkPreview/`), but a missing `/assets/` file is a 404 |

A **Durable Object** is a small server with memory of its own. There is one for
the whole game (`GameServerObject`, `server/src/worker.ts`), and it holds every
room in memory, as the Render server did.

Decided because the two halves then go live together and can't differ in
version, nothing sleeps for a minute, there are no addresses to keep in step, and
no card is needed. The price: the server runs only on Cloudflare. That is kept to
one file, `worker.ts`; the hub, the rooms and the clock are plain TypeScript.

- **Connections are plain WebSockets**, as Socket.IO doesn't run there.
  `shared/src/wire.ts` says how messages travel, `server/src/hub.ts` and
  `client/src/connection.ts` are the two ends. A ping every 25 s finds lost
  connections, and keeps the object awake while anyone is connected.
- **Its memory is cleared** when we deploy, when Cloudflare restarts it, or a
  minute or two after the last player disconnects. The rooms are saved in its own
  storage, each change before anyone hears of it (`server/src/saving.ts`), and are
  there again when it next starts (C, "If the server restarts").
- **Where it runs:** one place, asked to be in Western Europe (`locationHint: "weur"`),
  a middle point for players worldwide, as on Render. It is placed when it is first
  made and doesn't move afterwards.
- **What the browser may do** (issue #243): the page loads only what comes from our own
  address, and no other site can show it in a frame. The rules are in
  `client/public/_headers` for the page and its files, and in `worker.ts` for the Worker's
  own answers. A new source (a font, a statistics script) must be added there first, and in
  `scripts/check-worker.ts`, which compares them: until then the browser refuses it. The
  browser checks notice what they use, but they play no voice message: try one by hand.
- **Other websites** can't use it: the Worker refuses a connection from another
  site's page. That is not a lock, as a program can say it is anyone; the
  server's own checks (6.9) keep games safe.

The only setting is the secret `MOVE_KEY` (any long random text, at least 16
characters, the same for good). It signs every move and derives each seat's
token, so that after a restart a game is restored only from copies this server
made (ROADMAP 6.9). Without it a deploy fails, and a server doesn't start
(`server/src/signing.ts`, issue #243): copies would be trusted as they are, so anyone
could bring back a game with made-up moves. Only `npm run dev` runs without it.

### Free plan limits (official pages, checked 24 December 2026)

| Limit | Free | For us |
| --- | --- | --- |
| Time running | 13,000 GB-s a day | One object awake all day uses about 11,060 |
| Requests | 100,000 a day | Connections and messages to the server. Cloudflare counts 20 messages as one when billing; whether the free limit does isn't said |
| Memory | 128 MB for the object | Shared by all rooms, so at most 100 are open (`MAX_ROOMS`), 20 of them opened from one internet address (`MAX_ROOMS_AN_ADDRESS`; after a restart a room counts for whoever is back first), and 16 MB of recordings kept (`MAX_KEPT_SOUND_BYTES`). A player whose copy of a game finds no space tries again for two minutes, and then still finds the seat on the home page. Reading a message can take a hundred times as long as refusing it and holds up every game, so one refused for its name, length or speed isn't read, and one address may send 6 million characters of longer messages (over 2,000) at once, then 200,000 a second (`LONG_TEXT`): about one message of the largest size every ten seconds. Many addresses together can still slow the server down. A room takes about 0.5 MB after 2,000 moves in Node; **not measured** on Cloudflare |
| Rows written | 100,000 a day | **Past this the server can't start until the next day**, so saving stops at 80,000 (`MAX_ROWS_A_DAY`); games then go on without it. One room may use 5,000 of them (`MAX_ROWS_A_ROOM`), and what the players of one internet address do, in all rooms, 20,000 (`MAX_ROWS_AN_ADDRESS`; a wide IPv6 network twice that), so one player who writes all the time doesn't stop the saving for all. A restart starts these two counts again. What isn't saved is saved with the next change once there is room for it, and until then the browsers' copies bring a game back. A few addresses together can still use up the day. A move, a message or a change to a room is one row (measured), so about 80 games of 900 moves |
| Stats database (D1) | 100,000 rows written a day; 1,000 questions in one run of a program, a batch counting as one | At most 10,000 rows a day (`MAX_STATS_ROWS_A_DAY`), written together every 2 minutes at most. Cloudflare doesn't say whether the 1,000 begin again in a server that runs for days; if not, they last 33 hours of play without a pause, then numbers are lost until the next restart, and the admin page says so (docs/ADMIN.md, section 12) |
| Storage | 5 GB | All saved rooms are read into memory at every start, so at most 15 MB is saved, 2 MB a room (`MAX_SAVED`): rooms that don't fit in memory would stop every start. Full, it loads in Node with 100 MB |
| Builds | 3,000 minutes a month | |

Past a daily limit online play fails until 00:00 UTC; the page and one-screen
games go on. An open home page asks for the room list every 5 s, about 700
messages an hour, so it stops while the page is hidden.

Sources: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/),
[lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/),
[builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/),
[single-page apps](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/).

### When to pay

The goal is many players, but how many the free server can hold is **not
measured**. Do a load test before inviting the public (proposed). Then, when
moves are slow, the object restarts under load, or a daily limit comes close
(proposed):

- **One object per room**, so each has memory of its own. Such objects have to
  sleep between moves to stay within the free running time; the rooms being saved
  (9.7) is what makes that possible.
- **Cloudflare's paid plan** raises the daily limits (price not checked).

## E. Testing and releasing (plan)

### Test link before merging

None for now: only `main` is deployed. Cloudflare can give each branch its own
address, but such a page needs a game server of its own, never the live one (a
page with changed rules has another game version). **Open:** whether to set that
up. Until then, `npm run build` and `npm start` run a branch exactly as it would
go live, on your own computer.

### Releasing to players

**Until the public launch (decided 16 December 2026): merging updates the live
game.** Cloudflare builds and deploys `main` by itself (README, Deploying), which
is simplest while only we and friends play. What it costs:

- If `shared/` changed, pages already open are asked to reload.
- The server restarts, so online games stop for some seconds. Rooms and games come
  back (C), but a change to the rules may end a game. Better not merge during one.

**From the public launch:** merging does **not** update the live game. A
developer releases by hand (proposed: a "Release" button in GitHub Actions, with
automatic deploys turned off in Cloudflare):

1. Choose the minutes and write the message, including what is new.
2. Players online see the message with a countdown.
3. Online play pauses; no moves and no new rooms.
4. The new version is published.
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

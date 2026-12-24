# Computer players (bots)

The plan for Phase 12 in [ROADMAP.md](../ROADMAP.md). Section 1 is what the
owner decided (interview, 22 December 2026); the rest is how it fits the game
we have. Akindu builds this phase, alongside the owner's Phase 11 work.

Read first: [CLAUDE.md](../CLAUDE.md), [docs/ARCHITECTURE.md](ARCHITECTURE.md)
and [SPEC.md](../SPEC.md) Part 2 (online design).

## 1. What the owner decided

| Question | Decision |
| --- | --- |
| Can people tell a bot is a bot? | **Yes, by a small robot mark** on its player card, in the waiting room, in the room list and on the results page. Everything else is human: a real first name, human timing, human-style play. |
| Where do bots play? | **Public rooms fill themselves** with bots; **the host can add bots** in any room (public or private); **a local game** (one browser) can have bot seats. A player who leaves mid-game is *not* replaced by a bot (their property goes to the bank, as now). |
| When do bots join a public room? | If no person joins for a random **20–60 s**, a bot joins; more follow **5–25 s** apart, at random, **until the room is full**. The host still presses Start. |
| A person arrives in a room full of bots | Before the start, **the person takes a seat and the most recently added bot leaves**. A room with bots in it stays open to people in the room list. |
| How well do bots play? | **Mixed, like real people.** Each bot gets a random personality (section 4) and makes small, human mistakes. Some are good, some weak. |
| Trading | Bots **answer offers and send their own**, mostly to complete colour sets. |
| Chat | **Short written lines, free, no AI**, in English. Bots react to events now and then and answer simple messages ("hi", "gl", their name). Asked whether they are a bot, they say yes. |
| Names | **Real first names only** (Nimal, Sarah, Tomasz, Aiko…), an international mix. |
| Timing | **Natural:** 1–4 s for simple moves, 3–10 s for choices, now and then a longer pause, never near the turn clock. |
| Where online bots run | **In the host's browser.** If the host leaves or loses the connection, **another person's browser takes over** the bots without a pause. |
| Cheating | A changed browser could make its bots play badly on purpose. **Accepted:** games with bots give no points, so there is little to gain. Dice stay fair (the server supplies them). |
| Only bots left | When every person has gone bankrupt or left, **the game ends at once and the richest bot wins.** |
| Player points (planned for after launch) | **A game with any bot never counts** for points. |

## 2. The parts

```
shared/src/bots/          pure TypeScript, no browser or Node APIs (rule 6)
  brain.ts                chooseBotMove(state, botId, personality, random) → GameAction | null
  value.ts                what a tile, a set or a trade is worth to a player
  trading.ts              answering offers, making offers
  personality.ts          the personalities and their numbers
  timing.ts               botDelay(kind, personality, random) → ms
  names.ts                the names, and pickBotName(taken, random)
  chat.ts                 the written lines and when to say them
client/src/game/
  useLocalBots.ts         runs the bots of a local game
  useOnlineBots.ts        runs a room's bots in the browser chosen to run them
  BotMark.tsx             the robot mark, one component used everywhere
server/src/rooms.ts       bot seats, who runs them, filling public rooms
scripts/check-bots.ts     bot tournament (npm run check:bots)
```

How a bot plays, locally and online alike:

1. The browser that runs the bots sees the game waiting for a bot (its turn,
   an auction, an offer to it, a debt to raise).
2. It waits until its own screen has finished showing the last move (the
   dice have settled and the piece has stopped), so a bot never "plays
   before it could see".
3. It asks the brain for a move, waits `botDelay(...)`, then checks the game
   still wants that move (the state may have changed meanwhile) and sends it:
   locally to `applyAction`, online with `game:move` as that bot.

**The brain is a player, not a rule.** It only ever chooses from
`availableActions()` and `actionTiles` and sends ordinary actions, like a
person pressing buttons. The engine and the server treat its moves like
anyone else's. The brain never touches `state.rng`: it gets its own random
function, so tests can repeat its choices.

## 3. The engine: one flag and one ending

- `Player.bot?: true` (and the same on `NewPlayer` and on the room's `Seat`).
  Only two things read it: the screen (for the mark) and the "only bots left"
  ending. **No other rule may read it**, as with the theme. This changes the
  shape of `GameState`, so `SAVE_VERSION` goes up.
- **Only bots left:** after every action (where `applyAction` already releases
  prisoners and cancels impossible offers), if the game is still playing and
  every player still in it is a bot, the game ends: a new event
  `onlyBotsLeft`, then `endGame` with the richest (`rankByWealth`), as the
  turn limit does. Final places follow the usual order.
- A local game needs at least one person; a room always has a person as host
  (the host role never passes to a bot; a room with only bots in it closes).

## 4. Personalities

Each bot gets one at random, and a **skill** from 0.6 to 1.0 that scales how
often it makes mistakes. Starting numbers, to tune with `check:bots`:

| | Careful | Steady | Bold | Trader |
| --- | --- | --- | --- | --- |
| Buys a tile when cash after it stays above | $350 | $200 | $50 | $150 |
| Bids in an auction up to | 0.9 × price | 1.0 × | 1.3 × | 1.1 × (more for a tile it needs for a set) |
| …plus, for a tile that completes or blocks a set, this share of what it adds (`value.ts`) | half | half | half | all |
| Builds | slowly, keeps $300 | evenly, keeps $200 | as fast as it can | keeps $150 |
| Jail | pays early in the game, stays late in the game | pays | pays at once | pays |
| Sends trade offers | rarely | sometimes | sometimes | often |
| Speed | slower | normal | quick | normal |

**Mistakes** (about 2–8 % of choices, more with lower skill): a choice that is
legal but not the best, such as skipping a build, bidding $10 over its limit,
or turning down a fair trade. **Never** a choice that throws the game:
no bankruptcy while it can still raise money, no trade that hands someone a
full set cheaply, no buying that leaves it unable to pay rent it can see coming.

Always: Income Tax takes the cheaper choice; when owing, it raises money in a
sensible order (mortgage lone tiles first, sell houses last); bankruptcy only
when nothing is left.

## 5. Trading

- **Value:** `value.ts` prices a tile for a given player: its price, plus a lot
  more if it completes or blocks a colour set, plus stations by count.
- **Answering:** accept when what it gets is worth more to it than what it
  gives (with a personality margin), and never give a full set away below a
  high price. Answer after 5–15 s, and send `offer:looking` while "reading" it,
  as a person's screen does.
- **Offering:** only on its own turn, at most one offer every few turns, mostly
  to complete a set (offering cash, or a tile the other side needs). Never the
  same offer again after a refusal; no offers to someone who has turned down
  its last three.
- **Built in 12.2** (`shared/src/bots/trading.ts`, and `tradeGain` in
  `value.ts`, which prices a whole deal as the change in what a player's tiles
  are worth, plus cash): it answers every offer made to it at once (`answerOffer`);
  `makeOffer` looks for colour sets it is one tile short of, where another
  player holds the missing tile, and offers cash (or a tile of its own, with
  cash to even it) so that both sides gain, giving them a bigger share each
  time the same tile is refused. `chooseBotMove(state, id, personality, random,
  memory)` takes a `BotMemory`; whoever runs the bot keeps it and calls
  `rememberEvents(memory, id, events, turn)` after every action. Without a
  memory a bot only answers offers. Offers per style: careful 20 % of the
  chances and 5 rounds apart, steady and bold 50 % and 3, trader 70 % and 2.
  It does not counter-offer yet: it accepts or declines.
- **Speed:** the brain must decide in a few milliseconds on a mid-range phone,
  even with 5 bots: try a short list of candidate trades, not every one.

## 6. Timing

`botDelay(kind, personality, random)`, from when its screen finished showing
the last move:

| Kind | Delay |
| --- | --- |
| Simple (roll, end turn, pay the fine) | 1–4 s, mostly about 2 s |
| Choice (buy or not, tax, jail, build, sell) | 3–8 s |
| Auction bid | 1.5–6 s after the last bid (the countdown is `AUCTION_MS`, 10 s); stops at its limit |
| Answer an offer | 5–15 s |
| Make an offer | 6–15 s |
| First move of the game | 2–5 s |
| Now and then (about 1 in 25, not in auctions) | 6–12 s more |

Never more than 20 s in all: a person gets a kick vote after 30 s and is
removed after 90 s, and a bot must never come close. Quick bots run about
0.7 ×, slow ones about 1.3 ×.

## 7. Names and joining

- `names.ts`: about 150 real first names, international, written in English
  letters with normal capitals, men and women in about equal numbers, no
  famous people. A bot never gets a name already in the room (ignoring case).
  If a person joins with a bot's name, the bot quietly takes another (before
  the start only; names don't change in a game).
- A bot gets a free colour, like a person who doesn't choose.
- **Host adds a bot** ("Add bot" in the waiting room, host only, before the
  start): it joins after 1–3 s. The host can remove a bot before the start.
- **Public rooms fill themselves** (server, `rooms.ts`): a timer of a random
  20–60 s starts when a public room opens and starts again whenever a person
  joins; when it runs out a bot joins, then one more every 5–25 s until the
  room is full or the game starts. Private rooms never fill themselves.
- **A person arrives** at a room whose seats are full but holds bots: they
  join, and the most recently added bot leaves first.
- The room list shows people and bots apart, e.g. "2 players + 3 bots".

## 8. Online: who runs the bots

- The room has a **bot runner**: a person whose browser runs every bot in the
  room. At first it is the host. When the runner loses the connection or
  leaves, the server makes another connected person the runner (the longest
  seated) and says so in `room:updated`. It doesn't move back when the first
  runner returns, to avoid switching back and forth.
- New in the protocol: `room:addBot`, `room:removeBot` (host, before the
  start); `Seat.bot`; `Room.botRunner`; and an optional `as` (a bot's id) on
  `game:move`, `chat:send` and `offer:looking`. The server accepts `as` only
  from the room's current runner and only for a bot seat of that room;
  otherwise it refuses with an error. The move goes out with `playerId` set to
  the bot, so every browser applies it as the bot's.
- A move the old runner sent just before the handover may still arrive: the
  server refuses it once the runner has changed, and a move the rules don't
  allow is skipped by every browser, as today.
- The turn clock treats a bot like anyone: a bot whose runner is gone (every
  person lost their connection) is removed after 90 s like an idle player.
- The server never decides rules for bots: it only adds seats, picks names and
  join times, and checks who may speak for a bot. SPEC.md Part 2 gets a short
  section saying so.
- A bot's style and skill come from its seat id, so a bot plays the same way
  after a takeover; what it remembers of its own offers is lost. Bots agree to
  a kick vote (`voteKick`) once a person has voted, or a room with a bot could
  never kick an idle person. Bots alone never kick: a person playing only
  against bots has the whole 90 s.
- Built in 12.6: `npm run check:online` (two browsers and three bots; the host's
  tab closes mid-game).
- Bots never send voice messages.

## 9. Chat

- **Online only** (a local game has no chat).
- `chat.ts` holds short, casual English lines for about ten moments: the
  game starts; paying big rent; getting big rent; completing a set; going to
  jail; winning or losing an auction; a trade accepted or refused; someone
  going bankrupt; winning; and replies to "hi"/"hello", "gl", "gg", "lol", a
  message with its name, and "bot?"/"are you a bot" ("yep, I'm a bot 🤖").
  Lines have slots: `{name}`, `{tile}`, `{amount}`. Some are lower case, as
  people type.
- Each bot has a **chattiness** (some never write). At most one line per bot
  per 60 s, and one bot line in the room per 20 s. It "types" for 1.5–5 s
  depending on the length before the line appears.
- Bots never repeat or quote what a person wrote, so they can't be made to
  say something bad: every line they can say is in `chat.ts`.
- Built in 12.8: `BotChatter` lives in the bot runner's browser, and every
  browser tells its chatter of the bot lines it sees (`heard`), so the limits
  hold after a takeover. Asked "are you a bot?", even a bot that never writes
  says yes, after the room's gap if another bot has just spoken. Lines are sent
  with `chat:send` and `as` (the server accepts it only from the runner).

## 10. Checks

- **Unit tests** next to each part (the brain's choices in set positions, the
  value of trades, delays inside their limits, names unique).
- **`npm run check:bots`** (`scripts/check-bots.ts`, from 12.1): plays 200
  four-bot games (one of each style, seats and skills at random, the rules
  changing between standard, house rules and no auctions) and 200 games of one
  bot against three of the game checker's "play to win" players, then prints
  wins by style, game length, how each style plays (buys, houses, bids, jail,
  mortgages, bankruptcies), mistakes by skill and the slowest decision. Every
  bot move is checked against the brain's promises (`botPromiseBroken` in
  `shared/src/testing/botGames.ts`): bankruptcy only owing and with nothing
  left, the cheaper Income Tax, and no purchase, bid, house or payoff that
  leaves it unable to pay the rent it could land on next. It fails if a game
  has no winner (the turn limit counts: the richest wins), a bot is stuck,
  makes a move the engine refuses, falls back from its plan or breaks a
  promise, a decision takes over 20 ms, or a style wins under 15 % or over
  35 % of the four-bot games. `--check` also runs the game checker's
  `checkStep` and `checkState` on every action; `check:pr` and CI run it.
- **Against the checker's players** (decided 22 December 2026, in 12.1): they
  trade with each other at random, which is how they complete most colour
  sets, so a bot that can't trade yet wins far less than its share (about
  8 %); with their trading off, a like-for-like game, it wins its fair share
  (about 26 %). `check:bots` reports both. Since 12.2, when bots trade,
  `check:bots` fails if a bot wins under 40 % against them with their trading
  on (it wins about 70 %).
- **The game checker** (`gameCheck.ts`) learns the `bot` flag and the
  `onlyBotsLeft` event, and gets games where bots play against its random
  players; `check:full` adds full games played by bots.
- **The browser check** gets `--bots` (a local game against bots, and an
  online room that fills itself) and, with the online check, a room where the
  runner's browser closes and another takes over.

Built in 12.9: `check:full` also plays a fifth as many full games with the
brain's bots (marked as bots) against the checker's players, every action and
every bot promise checked (`fullBotGamePlans` in `botGames.ts`). A whole online
game with bots (two people and two bots, from a room to a winner, over sockets,
through the runner's `as` path) is a server test (`botGame.test.ts`).
`check:online` has a phone as its watching tab, and counts only robot marks that
can be seen: with five or six players the phone pills have no room for names, so
a bot's robot is a badge on the corner of its pill.

## 11. Working in parallel with Phase 11

The owner is rebuilding the pages for Model city (Phase 11) at the same time.
To keep merges easy:

- Steps 12.1 to 12.4 touch only `shared/` and the checks: no conflicts.
- 12.5 to 12.8 touch the setup page, the waiting room, the player cards and
  the room list, which Phase 11 also changes. Pull `main` before each step,
  keep page changes small (one `BotMark` component, a button, a row), and
  check both themes and a phone (`npm run check:browser -- --phone`).
- One branch and one pull request per step, as in CLAUDE.md; the owner
  reviews and merges each before the next starts.

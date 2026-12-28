# Admin dashboard

The plan for Phase 14 in [ROADMAP.md](../ROADMAP.md). Section 1 is what the
owner decided (22 and 27 December 2026); the rest is how it fits the game we have.
Rewritten on 27 December 2026 for the server on Cloudflare: the first plan was
for Render and a Postgres database.

Read first: [CLAUDE.md](../CLAUDE.md), [docs/ARCHITECTURE.md](ARCHITECTURE.md)
and [SPEC.md](../SPEC.md) Part 2 (online design; D for hosting, C5 for privacy).

**What it is for:** the owner wants to see who comes to the game, where they
come from, which games are being played right now, and how games go. It is a
private page for the owner, not part of the game.

## 1. What the owner decided

| Question | Decision |
| --- | --- |
| What does it show? | **Live games** (every room and game now), **visitors** (per day, phone or computer), **countries** (of visitors and of players) and **game stats** (games started and finished, length, players, leavers). |
| How is history kept? | In **D1**, Cloudflare's own database, on the free plan (27 December; before that a free Postgres at Neon). The same account as the game, and apart from the storage the games are saved in. Player points (planned for after launch) can use it too. |
| New and returning? | **Visitors: not told apart**; they are counted per day with nothing kept in the browser (section 6). **Players: yes, if they agree** (decided later on 27 December): a random number in their browser (step 14.12). They agree to it with the terms since 28 December (step 9.9), and can turn it off. |
| What is kept about a visitor's location? | **The country only.** The dashboard's data never holds an internet address. |
| How does it look? | Like the [design](https://claude.ai/artifact/BKLnHTiHZtih6QSyWaoVQj) the owner chose on 27 December: slate and blue, light and dark (private to the owner; in the style of the AdminKit demo, with our own code and drawing). |
| What else does it analyse? | Asked for on 27 December: the steps from a visit to a game, busy hours, when players leave, what happens in a game, whether bots and rules are fair, and how close the server is to its limits (section 7). |
| And after the owner's list of contents? | The same day, from a list the owner sent: what needs attention, one game opened up, the board tile by tile, links for posts in groups, why rooms don't start, characters, and what goes wrong (section 7). What on the list we can't show, and why, is in section 13. |
| How do we go about it? | **Plan first** (this document and Phase 14), then build it step by step, one pull request each. |

## 2. Where we start

- **The pages that play online already connect to the server** (home, invite and
  room pages: `useServerConnection` in `client/src/socket.ts`). So the server
  can count visits with no extra request. **A game on one screen, and the privacy
  and terms pages, open no connection: those visits are not counted**, and the
  dashboard says so. It stays that way: the privacy policy promises that a game
  on one screen stays on the device.
- **The server already knows every live game.** `RoomStore`
  (`server/src/rooms.ts`) holds every room and seat, and follows each game's
  state for the turn clock (`followed()`). The live page only reads it.
- **It knows when a room was opened and its game began** since 14.1: saved with
  the room (`SavedRoom`), so they are right after a restart too. Not known for a game that a
  browser brought back (9.7), or a room from before 14.1.
- **It has every move of a game until the room closes**, so what happened in a game can be
  counted when it ends, by playing its moves again (section 6).
- **Rooms survive a restart** (9.7), so a deployment doesn't end the games in the records.
- **Removals already say why** (`removePlayer` has a `RemovalReason`), so
  "how often people leave" needs no new engine action.
- **Cloudflare tells the country** with every request (`CF-IPCountry`), so no
  lookup table is needed.
- **9.4 Monitoring** keeps server error logging. Phase 14 does its usage part.

## 3. The parts

```
browser (home, invite, room)        Worker (worker.ts)              game server (one Durable Object)       D1
  /socket?version&device&page ───►  adds the address (as now)  ───► a visit; games as they   ─────────►  visits, games
                                    and the country                 start and end
                                                                    RoomStore + followed games
                                                                          ▲
/admin page (lazy-loaded)                                                 │ live
  GET /admin/api/…  + key     ───►  checks the key  ──────────────────────┘
                                                    ──────────────────────────── history (sums) ──────►  visits, games
```

### Rules that keep the game safe

1. **Stats never change a game.** The server only reads rooms and followed
   games; nothing in Phase 14 refuses, delays or changes a move. Rule 5 of
   CLAUDE.md stands.
2. **A database problem never stops a game.** No move waits for D1: writes go
   are collected in memory and made together, and if D1 is slow, full or down, the server
   logs one warning and drops them. Without a database the server plays as now. The
   foot of the page Live says how the database is.
3. **Stats write at most 10,000 rows a day.** Past the free plan's daily rows
   the game server **can't start** until the next day (SPEC.md Part 2, D).
   Cloudflare's pages don't say whether D1's rows count towards that, so we act as
   if they do: saving games stops at 80,000 of the 100,000, and 10,000 more for
   stats still leaves room. Past our limit that day's numbers are too low, and
   the dashboard says so.
4. **Nothing in `shared/` changes.** No rule knows about stats.
5. **The admin page costs players nothing:** it is its own lazy-loaded chunk,
   so the game's pages don't download it (13.7).
6. **Only `worker.ts` knows Cloudflare**, as now. It gives the server a small
   store (`StatsStore`), as it gives it `Storage` for the saved rooms.

## 4. Admin login

- **`ADMIN_KEY`**: a long random secret of the Worker (`openssl rand -hex 32`),
  at least 24 characters. Without it, or with a shorter one, the admin API
  answers 404, as if it didn't exist, and the log says why; the game runs as
  always. It is not in `secrets.required`, so a deploy never fails for it.
- The page `/admin` asks for the key and keeps it in `sessionStorage` (gone
  when the tab closes). Every request sends `Authorization: Bearer <key>`.
- **The Worker checks the key before anything reaches the game server**, in
  constant time (`timingSafeEqual` on hashes of both). So wrong keys can't slow
  the games down. Wrong guesses are not counted per address: nobody guesses a
  random key of this length, and counting would mean handling addresses.
- The page and the API share an address, so there is no CORS: other websites'
  pages can't read the answers. `Cache-Control: no-store` on all of them.
- One key, one owner. Several admins with their own logins are not planned.

## 5. Country

- The Worker passes `CF-IPCountry` on to the game server in a header of its own,
  written over whatever the visitor sent, as it does for the address
  (`ADDRESS_HEADER` in `worker.ts`).
- Two letters (`LK`, `DE`, …). `??` when unknown: Cloudflare's `XX`, Tor's `T1`,
  anything that isn't two letters, and development.
- It is kept by seat, in memory, until the room closes, so that a player who is away or left the
  game still has one (`server/src/countries.ts`). After a restart it isn't known until they are back. Players never
  see each other's country: it is in no message to a browser.
- The dashboard shows a flag (emoji from the code; Windows has none and shows the letters) and the country's name
  (`Intl.DisplayNames`, no extra data).

## 6. What is stored

D1 is SQLite. Names chosen by players, room codes, chat and internet addresses
are **not** stored: names and codes are in memory for the live page only.

**`visits_today`**: one row per visitor, for the running day (UTC) only.

| Column | What |
| --- | --- |
| `day` | the date (UTC) |
| `visitor` | a scrambled mark, the same for the same visitor on that day only (below) |
| `country` | two letters, or `??` |
| `device` | `phone`, `tablet` or `computer`, as the page's layout decides it |
| `page` | the first page of the day: home or invite link. Added up as `post` for everyone with a `link` |
| `via` | `website`, `android` or `iphone`: the apps' pages come from addresses of their own (`APP_ORIGINS` in `worker.ts`) |
| `hour` | the hour (UTC) of the first visit, so that today can be compared with yesterday up to the same hour |
| `step` | how far they came that day, 0 to 4: opened the page, took a seat in a room, played a game, played one to its end (or to their own bankruptcy), began another after that |
| `link` | from step 14.11: the code of the post's link they came by first that day (`?ref=`), or empty |

**`day_counts`**: `day`, `what`, `which` and `count`: for example `country`, `LK`, 12. Once a
day is over its visitors are added up into this table, **each thing on its own**, and its rows in
`visits_today` and its salt are deleted. So it can't be read from it that the visitor from one
country was the one on a tablet. Two things are kept together with the step, as the dashboard compares them: the device, and the link. The first visit from 03:00 UTC on does the adding up, or
the dashboard when it is opened: three hours late, so that a game over midnight can still end in the day it began. A
visit counts for the day the page was opened. At most 5,000 visitors a day are counted, 100 of them from one address. The same table counts, as they happen: rooms opened, reports by
reason (never who or what), rooms closed without a game and why, people refused at the door and
why, the most people and rooms at once, and since 14.8:

| `what` | `which` | From |
| --- | --- | --- |
| `back` | how soon a player who lost the connection in a game was back: under 5 s, 5 to 15, 15 to 30, 30 s or more (`BACK_AFTER`: `0` to `3`), or `gone` | `connections.ts`. Only while the game goes on for them. A reloaded page counts too |
| `answers` | how long a page took to answer the server's `ping`, there and back: under 50 ms, 50 to 100, 100 to 200, 200 to 400, more (`ANSWERED_IN`: `0` to `4`) | `hub.ts`, which asks each page every 25 s anyway. Written every 10 minutes, as it changes all the time |
| `problems` | the kind and the game version, `crashed/c76edb41d20e`: `stopped` (the server's own move failed, once a room), `failed` (a player's request hit an error), `crashed` (a page showed "Something went wrong"), `unsaved` (a restart would lose something of a room, or lost it, once a room), `numbers` (these statistics have a gap, once a day) | `Stats.problem` |
| `most` | also `saved`: the rows written that day to save the rooms | `SavedRooms.used` |

A page that crashes while it is online opens one more connection with `crashed=1` and closes it (`CrashNotice`,
`client/src/socket.ts`): only that it happened. A game on one screen says nothing. Anyone can pretend a crash, as anyone can pretend a visit.

**The visitor's mark** is a hash of the internet address, the browser's name
(User-Agent) and a random **salt** made anew each day. The salt is kept in the
database while the day lasts, as the server's memory is cleared too often. So
nobody can be followed from one day to the next. What this means for the numbers:

- Two people with the same browser on one network (a home, a school, a mobile
  network) can count as one, and a phone that goes from Wi-Fi to mobile data
  counts as two. The numbers are good for trends, not exact.
- A period's total is **daily visitors added up**: someone who comes on seven
  days counts seven times. The dashboard calls it "daily visits", not "people".

**`links`**: the owner's links for posts: `code`, `place` (Facebook, Reddit, …), `name` of the group,
`post` number and `made_at`. **Only a code in this table is counted**; any other is treated as no
code, so a stranger can't fill the database with made-up ones (the row is written with a look into this table).
The code is where, the group in up to 12 plain letters, and which post: `fb-a-01`. At most 500 links. A removed one keeps its row, marked
`removed`: it is shown and counted no more, and its code, which is still in old posts, is never given again.

**`games`**: one row per online game, written when it starts and updated when
it ends.

| Column | What |
| --- | --- |
| `id` | a hash of the game's seed: a game brought back after a restart finds its row again |
| `started_at`, `ended_at` | times; `ended_at` is empty while it runs. The busy hours come from them. A game that a browser brought back has no known start: both are its end then, and it counts in no average length |
| `waited` | seconds from opening the room to the start |
| `public` | public or private room |
| `players`, `bots` | how many people started, and how many bots |
| `countries` | the people's country codes in alphabetical order, not by seat |
| `rounds` | rounds played |
| `ending` | `winner`; `everyone-left`: every person left or was taken out (a bot has won it then), or the room closed first; or `lost` (no end a day after the start, and no such room open) |
| `winner_bot`, `winner_seat`, `winner_set` | whether a bot won, the winner's place in the turn order, and the colour set that brought them the most rent while they had all of it |
| `removals` | for each player removed: the reason (left, connection, idle, kicked) and the round |
| `turns`, `houses`, `auctions`, `jail`, `offers`, `trades` | turns played, houses and hotels built, auctions, times in jail, trades offered and agreed |
| `first_set`, `first_out` | the round of the first full colour set and of the first player out |
| `money` | the players' average money at the start of each round, up to 120, as JSON |
| `tiles`, `dice` | for each of the 40 tiles: landings, chances to buy, bought, auctions, winning bids, rent and how often it was paid, buildings, mortgages, players knocked out and money spent on it; and how often each dice total came. JSON; the whole record is under 6 KB (tested). In one row, as a row for each tile would be 40 a game |
| `characters` | the colours of the people's characters, in alphabetical order, not by seat: each character has a colour of its own |
| `version` | the game version it was played on |
| `back` | how many players lost the connection and came back in time |
| `written`, `voice`, `live` | whether written messages, voice messages and the live chat (by two or more) were used: yes or no, never what was said |
| `settings` | the room's house rules, as JSON |

**What happened in a game is counted once, when it ends**, by playing its moves again from the
start (`startOnlineGame`, `applyMove`) and reading the events. So nothing is tracked during play, a
restart loses nothing, and the engine stays the only place that knows the rules. Measured on
27 December in Node, 29 games of bots: 0.04 ms a move, 0.1 s for a middling game, 0.25 s for the
longest (6,000 moves, where the measuring stopped). Every other game waits meanwhile, so it is done in parts of 500 moves with a
pause between them. Not measured on Cloudflare. Only how players talked and who came back aren't in the moves: they are kept in memory, so a restart forgets them.

**How long it is kept:** a day's visitor marks until that day is added up;
totals and games for good. Cloudflare can restore D1 to any minute of the last 7
days (free plan; it can't be turned off), so deleted marks and salts can exist
there that long. We use it only for repairs, and the privacy policy says so.

**`players`** (step 14.12): one row per player **who agreed** to be counted when they come back.

| Column | What |
| --- | --- |
| `id` | a hash of the random number in the player's browser; the number itself is not stored here |
| `first_day`, `last_day` | the first and the latest day (UTC) they played online |
| `link` | the code of the post their visit of the first day is counted for, or empty |
| `day1`, `day7`, `day30` | whether they played on exactly that day after the first |

It is joined to nothing: not to visits, games, names or countries. The day's new and returning
players are counts in `day_counts` (`players`: `new`, `back`). Everything by week and by link is read from the
rows, so whoever changes their mind leaves those numbers too. **How many turned it off isn't sent by the browser**, as
nothing is sent before they agree: the page compares the players counted with all visitors who played. A player is
counted when they are in a started online game, at most once a day (UTC); at most 2,000 players a day and 100 from one address, as a
program can make up numbers.

**Agreeing** (`client/src/screens/TermsDialog.tsx`, `client/src/game/counted.ts`). Since step 9.9 there is no
question of its own: the window before a player's first online game has one button, **Agree and play**, and says
that it also agrees to the counting: *"With “Agree and play” you accept the terms of use and the privacy policy,
confirm that you are 13 or older, and agree that we count you when you come back"*, right above the button and always in sight, and *"To count players who come back, we keep a random number in your browser, with
no name in it. You can turn it off in the privacy policy."* Nothing is stored before that press. A choice made
before stays: a no is still a no. Whoever accepted the terms before 9.9 and never answered the old question isn't
asked and isn't counted. The privacy
policy has the choice, also before the first game: turning it off deletes the number at once and the row within about 15 seconds (2 minutes
after 100 of them in a day), or at the next connection if the server can't be reached now. It works on a day whose rows for stats are
used up, too.

After 13 months the number and its row are deleted, and the player is no longer counted. Nobody is asked again.

**An open risk (the owner's decision, 28 December 2026):** the rules below usually expect this yes to be separate
from the terms and free to refuse. One button for all is simpler for players, but may not count as a yes in the EU.
Someone with legal knowledge should read it. Going back is small: `terms.ask` in `App.tsx` without `counted.agreed()` counts nobody who doesn't
turn it on in the policy.

**Why everyone has to agree:** storing something on a device needs a yes in the EU unless the service can't
work without it ([EDPB guidelines 2/2023](https://edpb.europa.eu/system/files/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf)).
France ([CNIL](https://www.cnil.fr/en/sheet-ndeg16-use-analytics-your-websites-and-applications)) and, since
February 2026, the United Kingdom have exceptions for simple counting, each with its own conditions;
other countries differ, and an EU-wide change is not law yet. One rule for all is simpler
and safe. Checked in summaries on 27 December 2026, not by anyone with legal knowledge; players can be
13, and in parts of Europe a parent has to agree for those under 16, so ask about that too.

## 7. The dashboard page

`/admin`: a login, then a side menu with ten pages in groups (Now, Analysis, Growth, System). On a
phone the menu is at the bottom: Overview, Live, Visitors, Games, and the rest under **More**. Slate
and blue, light and dark. A period picker (today, 7 days, 30 days, 90 days, a year) for all but Live
and Board. Today is compared with yesterday up to the same hour.
The [design](https://claude.ai/artifact/BKLnHTiHZtih6QSyWaoVQj) shows every page. Its numbers are made up, except on
Board: those are counted from 180 whole games our bots played on the real engine.

Built, all of them: 1 to 4 (14.6), 5 and 7 (14.7), 6 (14.10), 8 (14.11), 9 (14.12), 10 (14.8), and one game opened from Live (14.9). A page has an address of its own (`/admin/visitors`; `client/src/admin/pages.ts`
lists them). Today isn't over, so its visits are compared until the last full hour, its place in a chart is
drawn with dots, and Countries shows no change for it. A change is only shown when the whole period before
was counted. The open rooms are asked for every 5 s on Live, every 15 s on Overview and once a minute elsewhere.
Board takes the latest 1,000 games of the past year, also those everyone left before the end; a round's money is shown while at least 10 games came so far.
Its dice are called unfair only past what fair dice reach once in a hundred times (Pearson's test), and not judged under 180 throws. What stands out are the fixed rules of `findings.ts`, each with the fewest visits or games it needs; a win is
called unfair only when it is over a quarter from a fair share and further than chance goes about once in twenty times.
A game has stopped when nothing has happened in it for 2 minutes: the server takes out a player who does nothing after 90 s, so something is wrong
with the server itself. An opened game shows the last 60 events; after a restart of the server they are there again, without their times. Reports are those since yesterday 00:00 UTC, so that whoever looks in the
morning sees last night's. The Server page's numbers of a day are compared with all of yesterday: they aren't counted by the hour.
"Before and after each new version" goes by the game version, a hash of `shared/src`: a change to the page or the server alone makes no new one.

Every page says how many games or visits it rests on, and in whose time its hours are. A zero that was
counted is `0`; a day before the counting began, or a day it stopped, is left empty and said so.

1. **Overview**: first **what needs attention**, by fixed rules from the same numbers and the live
   rooms (a room that waits long, a player away on their turn, a game that has stopped, new
   reports, a limit past 80%), each with a button to it, or "The rest is fine". Then games being played, daily visits, games started and average length, each with
   its change since the period before; visits by country on a map; devices; visits and games over
   time. **What stands out** says the most useful findings in words (the busiest time, how many
   come by an invite link, where people stop), made by fixed rules from the same numbers.
   **From a visit to a game**: opened the page, went into a room, played, played to the end.
2. **Live** (refreshes every 5 s, and stops while the page is hidden: each
   request wakes the game server): people connected, rooms waiting, games
   playing. For each room: code, public or private, waiting or playing,
   how long, round, and each player with colour, name, country, money,
   total value (`totalValue` in `shared/src/rules/winning.ts`, as on the results page) and
   connected, away or removed, or a bot. A closed room disappears. A waiting room says why it
   hasn't started. **Open** shows one game: the board with owners, houses and pieces; whose turn it
   is, what the game waits for and since when; the auction or trade that is on; and the last things
   that happened, in the words of the game's log. It only looks: nothing there changes a game.
3. **Visitors**: visits over time with the period before as a line, devices, where visits come from
   (an invite link, one of the owner's posts, or the home page), website or app, and the steps from
   a visit to a game: how many stop at each, and how far they come on each device.
4. **Countries**: a world map shaded by daily visits, and a table (country, daily visits, share,
   change, players). The map is a simplified public-domain outline (Natural Earth, 110 m), only in
   the admin chunk. It leaves out very small countries (Singapore, Malta): the table has them.
5. **Games**: games over time, average length and rounds, how games end, why and **when** players
   leave, players per game, house rules used, **the hours games start** (day of the week by hour,
   in the owner's own time), how long games take, what happens in a game, how players talk, how many
   rooms become a game, why the others don't, the wait before a game, who was refused at the door,
   the characters people pick, and the latest games (no names). Games and Fair play can be narrowed
   to public or private rooms, the number at the table, and with or without bots.
6. **Board**: the 40 tiles coloured by one measure at a time (landings, rent, what a tile earns for
   each $1 spent on it, how often it is bought, price at auction, buildings, mortgages, players knocked
   out), the numbers of the tile pressed, all tiles in a table, the dice against what fair dice
   give, players' money round by round, and when the first colour set and the first player out come.
   For any number of players, or one: money moves faster at a big table.
7. **Fair play**, to balance the rules: do bots win too often, does going first help, which
   colour sets the winners had, and what each house rule does to a game's length. A win is compared with
   a **fair share**: in a game of four, each has a quarter. Groups with too few games are left out, and
   the page says how many games it rests on, as small differences are chance.
8. **Links**: the owner makes a link for each post (`/?ref=fb-a-01`), and sees by group or by post how
   many came, went into a room, played, and played to the end, and players for each post. Ordered
   by players, not visits. Someone counts for the first link they came by that day. A link passed on
   keeps its code. Previews made by Facebook and others hardly count: they don't open a connection.
9. **Coming back**: new and returning players, how many play again on day 1, 7 and 30, by week
   (the last 12) and by link. Only players who agreed (section 6), and the page says what share of the visitors who played that is. A day
   that isn't over yet says "not yet", not 0.
10. **Server**: the most people and rooms at once, how many lost their connection and how soon they
   were back, how fast the server answers, problems (a game stopped by an error, a page that crashed,
   numbers or saves lost), the same numbers before and after each new version, reports by reason, and how close today is to the limits (100 rooms, 80,000 saved rows, 10,000 for stats),
   red from 80%.

What it can't show, and why: section 13.

Charts are drawn as plain SVG in React (no chart library: the admin chunk
stays small): one colour per meaning, the numbers of each chart in a table under it, colours checked
for colour-blind readers in both looks.

## 8. The admin API

All need the key, all JSON. All `GET`, except making and removing a link.

| Path | Answers | From |
| --- | --- | --- |
| `/admin/api/live` | connections, rooms, seats and a summary of each game; today's limits and how much of them is used | the game server's memory |
| `/admin/api/live/<code>` | one room: its game's state (without what its dice come from) and the last 60 events; `room: null` when it has closed | the game server's memory |
| `/admin/api/visits?days=30` | per day: visitors, by device, first page, website or app, and step | D1 |
| `/admin/api/board?days=366` | sums for each tile, the dice, money by round, of the latest 1,000 games of those days that were counted; narrowed as the games are | D1 |
| `/admin/api/returning?days=30` | per day: new and returning; per week and per link: day 1, 7 and 30; how many visitors played, whatever they said | D1 |
| `/admin/api/links?days=30` | per link: visits by step. `POST` with `{ place, name }` makes the link for the next post there, `DELETE` with `?code=` removes one (`stats/links.ts`). Nothing else can be changed | D1 |
| `/admin/api/countries?days=30` | per country: daily visits, players, games | D1 |
| `/admin/api/games?days=30` | per day and hour: started, finished; totals for everything on Games and Fair play, narrowed by room, table and bots; the latest 10 games | D1 |
| `/admin/api/server?days=30` | per day: most people and rooms at once; sums: lost connections, answers, reports by reason, problems by kind, game versions | D1 |

Each history answer also holds the same number of days before, for the changes and the line.
The history answers are sums; no single visitor's row leaves the server. The latest games do, as
they hold no names and no room codes. `wrangler.jsonc` lists `/admin/api/*` in `run_worker_first`;
`/admin` itself is the page, like `/privacy`.

## 9. Setting it up

Once, by the owner; the README gets the details in the step that needs them.

1. **14.1:** make the key and add it to the Worker as a **Secret**, `ADMIN_KEY`.
2. **14.2:** make the database, kept in the EU:
   the steps are in the README ("The stats database"). In the account the Worker is in, and with the
   EU chosen: neither can be changed afterwards. Its id goes into `wrangler.jsonc` (it is no secret). **Before 14.2
   is merged**, as merging deploys.

The server makes and updates the tables itself (numbered SQL, run in order when
the database is first used), so deploying stays as it is.

## 10. Checks

- **Server tests** for each part: the key (none set, too short, missing, wrong,
  right), the live summary from a `RoomStore` with games in it, countries,
  visits and games written through `StatsStore`. The SQL is tested as it is, on
  the SQLite in Node (`node:sqlite`).
- **`npm run check:worker`** does the same on Cloudflare's own runtime with a
  local D1: the key, a visit, a game's record, and no address in the database.
- **Screen tests** for the dashboard's sums and labels (period, empty days,
  `??` country).
- **`npm run check:online`** also looks at what the browser keeps: nothing before the player agrees to the terms, their yes and the random number after. It opens `/admin/live` in a tab beside its real game: the page must list that
  game with the right players and the money the players see, on a computer and a phone.
- **`npm run check:browser -- --admin`** (14.8, about 40 s) plays a game with two bots and opens the admin page in a second tab: Live
  must show the same players and money, and the game opened from there the same owners; every page of the menu must open at four sizes with no error, too wide a part or button too small to tap,
  a link must be made on the Links page and a visit through it counted, a player who agreed must show on Coming back, the Server page must show the server's own limits, and count the game's page, which is made to crash at the end.
- **By hand on the live site**, once: the real country arrives, and the database
  holds no address.

## 11. Privacy

- **Every step that keeps or shows something new changes the privacy policy in
  the same pull request** (`client/src/screens/LegalText.tsx`, and the table in SPEC.md
  Part 2, C5), because merging puts it live. 14.1: the few people who run the
  game can see the open rooms, with names and money. 14.3: the country. 14.4:
  visits. 14.5: game records. 14.11: which of our posts a visitor came from. 14.12: the
  random number, what it is for, how long it is kept, and how to turn it off; Google Play's form about
  data changes too.
- Data kept: daily counts of visits (country, device, first page, website or app, how far they
  came, by which of our posts), of rooms and of reports by reason, and game records with no names. No addresses, emails or chat. (A player's report goes to the
  team's Discord channel with names and chat, and is not kept here: SPEC.md Part 2, C4.)
- **Never write "we don't keep internet addresses":** Cloudflare's technical logs
  have them for up to 7 days, as the policy says. What is true: "Our visit
  statistics hold the country, never the internet address."
- The daily mark is made from the address, so while the day lasts it still counts
  as personal data, and the policy must say so. Counting without a key in the
  browser is a common way to avoid a consent notice, but nobody with legal
  knowledge has checked it for us (as for the whole policy: SPEC.md Part 2, C5).

## 12. Limits (Cloudflare's pages, checked 27 December 2026)

| D1, free plan | Limit | For us |
| --- | --- | --- |
| Rows written | 100,000 a day | At most 10,000 (section 3). A visitor is 2 to 5 (written, each step further, then deleted), a game about 2, so there is room for at least 2,000 visitors a day |
| Questions in one run of a program | 1,000; a batch is one | Cloudflare doesn't say whether these begin again within a server that runs for days. So the game server writes together, every 2 minutes at most (and 15 s after the last write when the last player leaves): 33 hours of play without a pause. Not measured live. **The history the dashboard reads is read by the Worker**, where each request is a run of its own, never by the game server |
| Rows read | 5 million a day | The sums read a day's counts and the games, not visitors |
| Size | 500 MB a database | Years of totals and games |
| Restore history | 7 days | Section 6 |

Sources: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/),
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/),
[data location](https://developers.cloudflare.com/d1/configuration/data-location/),
[Cloudflare's headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/),
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## 13. What the owner's list has that we can't show

The list of 27 December covers a game with accounts and a shop. We have neither.

| On the list | Why not | What we show instead |
| --- | --- | --- |
| Player profiles, registrations, a player's record, win rate and history | There are no accounts (SPEC.md Part 2): a name lasts as long as its room | The players of a live game, while it is played |
| Returning **visitors**, and players who turned it off | No number is kept in their browser | Players who agreed (step 14.12); who played another game the same day |
| Revenue, payments, wallets, rewards, events, announcements | There is no shop and nothing is sold | Nothing, until there is |
| Handling reports, bans, appeals | Reports go to the team's Discord channel and are not kept here (SPEC.md Part 2, C4). A ban needs accounts | Reports by reason |
| Several admins, roles, a history of what they did | One owner, one key, and the dashboard changes nothing but its own links | |
| Replaying a finished game | Its moves are gone when the room closes | The game's record; the last events while it is live |
| Comparing boards | There is one board | Ready for a second: a game's record gets the board's name when there is one |
| Frame rate, loading time, processor, memory | The page would have to measure and send it, and Cloudflare shows its own part | How fast the server answers, crashes |
| Cost of a campaign | We don't pay for any | Players for each post |

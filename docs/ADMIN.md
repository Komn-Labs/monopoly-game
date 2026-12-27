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
| New and returning visitors? | **Not told apart** (27 December). That needs a key kept in the visitor's browser, which in the EU may need their consent. Visitors are counted per day without one (section 6). |
| What is kept about a visitor's location? | **The country only.** The dashboard's data never holds an internet address. |
| How does it look? | Like the [design](https://claude.ai/artifact/HoyCjQ4D1aRFhhNgrjFks6) the owner approved on 27 December (private to the owner; made after the Azia and AdminKit demos, with our own code, colours and letters). |
| What else does it analyse? | Asked for on 27 December: the steps from a visit to a game, busy hours, when players leave, what happens in a game, whether bots and rules are fair, and how close the server is to its limits (section 7). |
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
- **It doesn't know when a room was opened or its game began.** 14.1 adds both, saved with
  the room (`SavedRoom`), so they are right after a restart too.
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
   through a short queue, and if D1 is slow, full or down, the server logs one
   warning and drops them. Without a database (`npm run dev`, tests) the server
   plays as now, and the dashboard says "No database".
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
- It is kept with the connection, in memory, for the live page. Players never
  see each other's country: it is in no message to a browser.
- The dashboard shows a flag (emoji from the code) and the country's name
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
| `page` | the first page of the day: home or invite link |
| `via` | `website`, `android` or `iphone`: the apps' pages come from addresses of their own (`APP_ORIGINS` in `worker.ts`) |
| `step` | how far they came that day: `opened` the page, `joined` a room, `played` a game, `finished` one |

**`day_counts`**: `day`, `what`, `which` and `count`: for example `country`, `LK`, 12. Once a
day is over its visitors are added up into this table, **each thing on its own**, and its rows in
`visits_today` and its salt are deleted. So it can't be read from it that the visitor from one
country was the one on a tablet. The first visit of a new day does the adding up, or
the dashboard when it is opened. The same table counts, as they happen: rooms opened, reports by
reason (never who or what), the most people and rooms at once, and the rows saved that day.

**The visitor's mark** is a hash of the internet address, the browser's name
(User-Agent) and a random **salt** made anew each day. The salt is kept in the
database while the day lasts, as the server's memory is cleared too often. So
nobody can be followed from one day to the next. What this means for the numbers:

- Two people with the same browser on one network (a home, a school, a mobile
  network) can count as one, and a phone that goes from Wi-Fi to mobile data
  counts as two. The numbers are good for trends, not exact.
- A period's total is **daily visitors added up**: someone who comes on seven
  days counts seven times. The dashboard calls it "daily visits", not "people".

**`games`**: one row per online game, written when it starts and updated when
it ends.

| Column | What |
| --- | --- |
| `id` | a hash of the game's seed: a game brought back after a restart finds its row again |
| `started_at`, `ended_at` | times; `ended_at` is empty while it runs. The busy hours come from them |
| `waited` | minutes from opening the room to the start |
| `public` | public or private room |
| `players`, `bots` | how many people started, and how many bots |
| `countries` | the people's country codes in alphabetical order, not by seat |
| `rounds` | rounds played |
| `ending` | `winner`, `everyone-left`, or `lost` (no end a day after the start, and no such room open) |
| `winner_bot`, `winner_seat`, `winner_set` | whether a bot won, the winner's place in the turn order, and the colour set that brought them the most rent |
| `removals` | for each player removed: the reason (left, connection, idle, kicked) and the round |
| `counts` | houses built, auctions, times in jail and trades agreed, as JSON |
| `talk` | whether written messages, voice messages and the live chat were used: yes or no, never what was said |
| `settings` | the room's house rules, as JSON |

**What happened in a game is counted once, when it ends**, by playing its moves again from the
start (`startOnlineGame`, `applyMove`) and reading the events. So nothing is tracked during play, a
restart loses nothing, and the engine stays the only place that knows the rules. Measured on
27 December in Node, 29 games of bots: 0.04 ms a move, 0.1 s for a middling game, 0.25 s for the
longest (6,000 moves, where the measuring stopped). Every other game waits meanwhile, so it is done in parts of 500 moves with a
pause between them. Not measured on Cloudflare. Only `talk` isn't in the moves: it is kept with the room.

**How long it is kept:** a day's visitor marks until that day is added up;
totals and games for good. Cloudflare can restore D1 to any minute of the last 7
days (free plan; it can't be turned off), so deleted marks and salts can exist
there that long. We use it only for repairs, and the privacy policy says so.

## 7. The dashboard page

`/admin`: a login, then a side menu with seven pages. On a phone the menu is at the bottom, with
Countries, Fair play and Server under **More**. A dark and a light look, both in the game's own
colours and letters. A period picker (today, 7 days, 30 days, 90 days, a year) for all but Live.
The [design](https://claude.ai/artifact/HoyCjQ4D1aRFhhNgrjFks6) shows every page with sample numbers.

1. **Overview**: games being played, daily visits, games started and average length, each with
   its change since the period before; visits by country on a map; devices; visits and games over
   time. **What stands out** says the most useful findings in words (the busiest time, how many
   come by an invite link, where people stop), made by fixed rules from the same numbers.
   **From a visit to a game**: opened the page, went into a room, played, played to the end.
2. **Live** (refreshes every 5 s, and stops while the page is hidden: each
   request wakes the game server): people connected, rooms waiting, games
   playing. For each room: code, public or private, waiting or playing,
   how long, round, and each player with colour, name, country, money,
   total value (`totalValue` in `shared/src/rules/winning.ts`, as on the results page) and
   connected, away or removed, or a bot. A closed room disappears.
3. **Visitors**: visits over time with the period before as a line, devices, first pages,
   website or app, and the steps from a visit to a game.
4. **Countries**: a world map shaded by daily visits, and a table (country, daily visits, share,
   change, players). The map is a simplified public-domain outline (Natural Earth, 110 m), only in
   the admin chunk. It leaves out very small countries (Singapore, Malta): the table has them.
5. **Games**: games over time, average length and rounds, how games end, why and **when** players
   leave, players per game, house rules used, **the hours games start** (day of the week by hour,
   in the owner's own time), how long games take, what happens in a game, how players talk, and
   how many rooms become a game.
6. **Fair play**, to balance the rules: do bots win too often, does going first help, which
   colour sets the winners had, and what each house rule does to a game's length. A win is compared with
   a **fair share**: in a game of four, each has a quarter. Groups with too few games are left out, and
   the page says how many games it rests on, as small differences are chance.
7. **Server**: the most people and rooms at once, how many lost their connection, reports by
   reason, and how close today is to the limits (100 rooms, 80,000 saved rows, 10,000 for stats),
   red from 80%.

Not on it, as we don't collect it: new and returning visitors, time on a page, and what anyone did
by name. Not possible either: one-screen games.

Charts are drawn as plain SVG in React (no chart library: the admin chunk
stays small): one colour per meaning, the numbers of each chart in a table under it, colours checked
for colour-blind readers in both looks.

## 8. The admin API

All `GET`, all need the key, all JSON.

| Path | Answers | From |
| --- | --- | --- |
| `/admin/api/live` | connections, rooms, seats and a summary of each game | the game server's memory |
| `/admin/api/visits?days=30` | per day: visitors, by device, first page, website or app, and step | D1 |
| `/admin/api/countries?days=30` | per country: daily visits, players, games | D1 |
| `/admin/api/games?days=30` | per day and hour: started, finished; totals for everything on Games and Fair play | D1 |
| `/admin/api/server?days=30` | per day: most people and rooms at once, saved rows, reports by reason; today's limits | memory and D1 |

Each history answer also holds the same number of days before, for the changes and the line.
The history answers are sums made by SQL; no single visitor's or game's row
leaves the server. `wrangler.jsonc` lists `/admin/api/*` in `run_worker_first`;
`/admin` itself is the page, like `/privacy`.

## 9. Setting it up

Once, by the owner; the README gets the details in the step that needs them.

1. **14.1:** make the key and add it to the Worker as a **Secret**, `ADMIN_KEY`.
2. **14.2:** make the database, kept in the EU:
   `npx wrangler d1 create spinit-stats --jurisdiction eu`. This can't be changed
   afterwards. Its id goes into `wrangler.jsonc` (it is no secret). **Before 14.2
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
- **The browser check** gains `--admin`: with a test key, it plays as now in
  one tab and opens `/admin` in another, which must list that game with the
  right players and money. `check:pr` and CI run it.
- **By hand on the live site**, once: the real country arrives, and the database
  holds no address.

## 11. Privacy

- **Every step that keeps or shows something new changes the privacy policy in
  the same pull request** (`client/src/screens/LegalText.tsx`, and the table in SPEC.md
  Part 2, C5), because merging puts it live. 14.1: the few people who run the
  game can see the open rooms, with names and money. 14.3: the country. 14.4:
  visits. 14.5: game records.
- Data kept: daily counts of visits (country, device, first page, website or app, how far they
  came), of rooms and of reports by reason, and game records with no names. No addresses, emails or chat. (A player's report goes to the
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
| Rows read | 5 million a day | The sums read a day's counts and the games, not visitors |
| Size | 500 MB a database | Years of totals and games |
| Restore history | 7 days | Section 6 |

Sources: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/),
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/),
[data location](https://developers.cloudflare.com/d1/configuration/data-location/),
[Cloudflare's headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/),
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

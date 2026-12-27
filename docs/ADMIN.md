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
- **It doesn't know when a game began.** 14.1 adds that, saved with the room
  (`SavedRoom`), so it is right after a restart too.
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

**`visit_totals`**: `day`, `country`, `device`, `page` and how many `visitors`.
Once a day is over it is added up into this table, and its rows in
`visits_today` and its salt are deleted. The first visit of a new day does it, or
the dashboard when it is opened.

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
| `started_at`, `ended_at` | times; `ended_at` is empty while it runs |
| `public` | public or private room |
| `players`, `bots` | how many people started, and how many bots |
| `countries` | the people's country codes in alphabetical order, not by seat |
| `rounds` | rounds played |
| `ending` | `winner`, `everyone-left`, or `lost` (no end a day after the start, and no such room open) |
| `removals` | how many were removed, by reason (left, connection, idle, kicked) |
| `settings` | the room's house rules, as JSON |

**How long it is kept:** a day's visitor marks until that day is added up;
totals and games for good. Cloudflare can restore D1 to any minute of the last 7
days (free plan; it can't be turned off), so deleted marks and salts can exist
there that long. We use it only for repairs, and the privacy policy says so.

## 7. The dashboard page

`/admin`, Model city's night look (`screens/lobby.css` colours), works on a
phone too. Four sections, one below the other, with a period picker (today,
7 days, 30 days, 90 days, a year) for the three history sections:

1. **Live now** (refreshes every 5 s, and stops while the page is hidden: each
   request wakes the game server): people connected, rooms waiting, games
   playing. A table of rooms: code, public or private, waiting or playing,
   how long, round, and each player with colour, name, country flag, money,
   total value (`totalValue` in `shared/src/rules/winning.ts`, as on the results page) and
   connected, away or removed, or a bot. A closed room disappears.
2. **Visitors**: visitors per day (bars), daily visits for the period,
   phone / tablet / computer split, first pages.
3. **Countries**: a world map shaded by daily visits, and a table (country,
   daily visits, players, games) sorted by visits. The map is a simplified
   public-domain outline (Natural Earth, 110 m), only in the admin chunk.
4. **Games**: games started and finished per day, average length and rounds,
   players per game, how games end, removals by reason, and which house rules
   rooms use.

Charts are drawn as plain SVG in React (no chart library: the admin chunk
stays small): one colour per meaning, labels on the bars, readable in the dark look.

## 8. The admin API

All `GET`, all need the key, all JSON.

| Path | Answers | From |
| --- | --- | --- |
| `/admin/api/live` | connections, rooms, seats and a summary of each game | the game server's memory |
| `/admin/api/visits?days=30` | per day: visitors, by device, by first page | D1 |
| `/admin/api/countries?days=30` | per country: daily visits, players, games | D1 |
| `/admin/api/games?days=30` | per day: started, finished; totals for length, rounds, players, endings, removals, settings | D1 |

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
- Data kept: daily visit counts by country, device and first page, and game
  records with no names. No addresses, emails or chat. (A player's report goes to the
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
| Rows written | 100,000 a day | At most 10,000 (section 3). A visitor is about 2 (written, then deleted), a game about 2 |
| Rows read | 5 million a day | The sums read totals, not visitors |
| Size | 500 MB a database | Years of totals and games |
| Restore history | 7 days | Section 6 |

Sources: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/),
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/),
[data location](https://developers.cloudflare.com/d1/configuration/data-location/),
[Cloudflare's headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/),
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

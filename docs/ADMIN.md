# Admin dashboard

The plan for Phase 14 in [ROADMAP.md](../ROADMAP.md). Section 1 is what the
owner decided (22 December 2026); the rest is how it fits the game we have.

Read first: [CLAUDE.md](../CLAUDE.md), [docs/ARCHITECTURE.md](ARCHITECTURE.md)
and [SPEC.md](../SPEC.md) Part 2 (online design and hosting).

**What it is for:** the owner wants to see who comes to the game, where they
come from, which games are being played right now, and how games go. It is a
private page for the owner, not part of the game.

## 1. What the owner decided

| Question | Decision |
| --- | --- |
| What does it show? | **Live games** (every room and game now), **visitors** (per day, new and returning, phone or computer), **countries** (of visitors and of players) and **game stats** (games started and finished, length, players, leavers). |
| How is history kept? | **A free hosted database** (Postgres). The Render server forgets everything when it sleeps or restarts, so history can't live in its memory. Player points (planned for after launch) will need a database too. |
| What is kept about a visitor's location? | **The country only.** The server looks it up from the internet address when the visitor connects, then forgets the address. **No internet address is ever stored or logged.** |
| How do we go about it? | **Plan first** (this document and Phase 14), then build it step by step, one pull request each. |

## 2. Where we start

- **Every page visit already reaches the server.** The page opens its socket as
  it loads (`client/src/socket.ts`), to wake a sleeping server. So the server
  can count visits with no extra request. A visitor who leaves before a
  sleeping server wakes (about a minute) is not counted: the numbers are a
  little low after quiet hours, and the dashboard says so.
- **The server already knows every live game.** `RoomStore`
  (`server/src/rooms.ts`) holds every room and seat, and since 6.6 follows each
  game's state for the turn clock (`followed()`). The live page only reads it.
- **Removals already say why** (`removePlayer` has a `RemovalReason`), so
  "how often people leave" needs no new engine action.
- **9.4 Monitoring** asks for "basic usage logs". Phase 14 does the usage part;
  9.4 keeps server error logging.

## 3. The parts

```
browser (any page)                    server (Render)                     Postgres (Neon)
  socket connects with ────────────►  connection: country from the  ────►  visits
  { version, visitor, device }        address (then forgotten)            games
                                      RoomStore + followed games ────────►  (start, end, removals)

/admin page (lazy-loaded) ── GET /admin/api/… with the admin key ──► live: from memory
                                                                     history: from Postgres
```

### Rules that keep the game safe

1. **Stats never change a game.** The server only reads rooms and followed
   games; nothing in Phase 14 refuses, delays or changes a move. Rule 5 of
   CLAUDE.md stands.
2. **A database problem never stops a game.** Writes are fire-and-forget with a
   short queue: if Postgres is slow or down, the server logs one warning and
   drops stats; games go on. The server starts and plays without
   `DATABASE_URL` (development, tests, CI): history is then off and the
   dashboard says "No database".
3. **Nothing in `shared/` changes** except the protocol types (`ConnectAuth`
   gains `visitor` and `device`). No rule reads them.
4. **The admin page costs players nothing:** it is its own lazy-loaded chunk,
   so the game's pages don't download it (13.7).

*Written for the server on Render. Since 24 December 2026 it is a Cloudflare
Worker (SPEC.md Part 2, D): secrets are the Worker's, there is no
`CLIENT_ORIGIN` (the page and the API share an address), and the country comes
with every request. Since 9.7 open rooms survive a restart. Bring this plan up to date before building it.*

## 4. Admin login

- **`ADMIN_KEY`**: a long random secret, an environment variable on Render
  (at least 24 characters; shorter stops the server at start, like
  `MOVE_KEY`). Without it the admin API answers 404, as if it didn't exist.
- The page `/admin` asks for the key and keeps it in `sessionStorage` (gone
  when the tab closes). Every request sends `Authorization: Bearer <key>`;
  the server compares in constant time (`crypto.timingSafeEqual`) and limits
  wrong guesses per address in memory, as `server/src/addresses.ts` does for room codes.
- The API answers only the page addresses in `CLIENT_ORIGIN` (CORS), as the
  socket does.
- One key, one owner. Several admins with their own logins are not planned.

## 5. Country lookup

- **First choice: a header.** Render runs behind Cloudflare, which can add
  `CF-IPCountry`. Step 14.3 checks on the real Render service what arrives. If
  the header is there, it is used and no lookup table is needed.
- **Otherwise: an offline table.** The address comes from `CF-Connecting-IP`
  (or the first `X-Forwarded-For` entry, checked on Render), and the country
  from **DB-IP IP to Country Lite** (free, CC BY 4.0, MMDB file, about 7 MB),
  read with the `maxmind` package. The table ships with the server (npm
  package `@ip-location-db/dbip-country-mmdb`, updated when we update
  packages). The licence asks for credit: the dashboard shows
  "IP geolocation by DB-IP" with a link to db-ip.com.
- Result: a two-letter code (`LK`, `DE`, …) or `??` when unknown (local
  addresses, development). The address itself goes nowhere: not into the
  database, not into logs, not onto the socket's data.
- The dashboard shows a flag (emoji from the code) and the country's name
  (`Intl.DisplayNames`, no extra data).

## 6. What is stored

Two tables. Names chosen by players are **not** stored: they are in memory for
the live page only.

**`visits`**: one row per visitor per day.

| Column | What |
| --- | --- |
| `day` | the date (UTC) |
| `visitor` | the browser's visitor key (below), hashed with a server secret, so the table can't be matched to a browser |
| `country` | two letters, or `??` |
| `device` | `phone`, `tablet` or `computer`, as the page's layout decides it (`usePhoneLayout`) |
| `first_day` | the day this visitor was first seen: new when it equals `day` |
| `page` | the first page of the day: home, invite link, local game |

The **visitor key** is a random text the page keeps in `localStorage` and sends
in `ConnectAuth`. It only tells "the same browser came back"; it is not an
account. Clearing the browser makes a new visitor.

**`games`**: one row per online game, written when it starts and updated when
it ends.

| Column | What |
| --- | --- |
| `started_at`, `ended_at` | times; `ended_at` empty while it runs or if the server lost it |
| `public` | public or private room |
| `players` | how many started; `bots` how many were bots (Phase 12) |
| `countries` | the players' country codes, in seat order |
| `rounds` | rounds played |
| `ending` | `winner`, `everyone-left` or `lost` (server restarted or slept) |
| `removals` | how many were removed, by reason (left, connection, idle, kicked) |
| `settings` | the room's house rules, as JSON |

One-screen (local) games never reach the server and are not counted: visits
on `/local` are.

**How long it is kept:** daily totals forever; `visits` rows older than 400
days are deleted (enough for "this month against last year"), by the server
once a day.

## 7. The dashboard page

`/admin`, Model city's night look (`screens/lobby.css` colours), works on a
phone too. Four sections, one below the other, with a period picker (today,
7 days, 30 days, 90 days, a year) for the three history sections:

1. **Live now** (refreshes every 5 s): people connected, rooms waiting, games
   playing. A table of rooms: code, public or private, waiting or playing,
   how long, round, and each player with colour, name, country flag, money,
   total value (`totalValue` in `shared/src/rules/winning.ts`, as on the results page) and
   connected, away or removed. A finished or empty room disappears.
2. **Visitors**: visitors per day (bars, new and returning stacked), totals
   for the period, phone / tablet / computer split, first pages.
3. **Countries**: a world map shaded by visitors, and a table (country,
   visitors, players, games) sorted by visitors. The map is a simplified
   public-domain outline (Natural Earth, 110 m), only in the admin chunk.
4. **Games**: games started and finished per day, average length and rounds,
   players per game, how games end, removals by reason, and which house rules
   rooms use.

Charts are drawn as plain SVG in React (no chart library: the admin chunk
stays small). The dashboard follows the dataviz guidance: one colour per
meaning, labels on the bars, readable in the dark look.

## 8. The server's admin API

All `GET`, all need the key, all JSON.

| Path | Answers |
| --- | --- |
| `/admin/api/live` | rooms, seats and followed game summaries from memory; sockets connected |
| `/admin/api/visits?days=30` | per day: visitors, new, by device, by first page |
| `/admin/api/countries?days=30` | per country: visitors, players, games |
| `/admin/api/games?days=30` | per day: started, finished; totals for length, rounds, players, endings, removals, settings |

The history answers are sums made by SQL; no single visitor row ever leaves
the server.

## 9. Checks

- **Server tests** for each part: the key (missing, wrong, right, too many
  guesses), the live summary from a `RoomStore` with games in it, the country
  lookup with a fake table, visits and games written through a store
  interface. The Postgres store is tested against **PGlite** (Postgres in
  process, no Docker), with the same SQL as production.
- **Screen tests** for the dashboard's sums and labels (period, empty days,
  `??` country).
- **The browser check** gains `--admin`: with a test key, it plays as now in
  one tab and opens `/admin` in another, which must list that game with the
  right players and money. `check:pr` runs it.
- **By hand on Render**, once: the real country arrives, and nothing in the
  logs or database holds an address.

## 10. Privacy

- Data kept: a hashed visitor key, country, device, first page, and anonymous
  game rows. No names, addresses, emails or chat. (A player's report goes to the
  team's Discord channel with names and chat, and is not kept here: SPEC.md Part 2, C4.)
- A short line on the home page (and in the README): "We count visits and the
  country they come from. We don't keep internet addresses."
- The visitor key is kept in the browser. In the EU, a key kept in the
  browser for statistics may need the visitor's consent (section 11).

## 11. Not decided yet

1. **Consent for the visitor key in the EU.** Choices: (a) keep the key and
   add a small "OK" notice for EU visitors; (b) no key: count visitors per day
   by a hash of address and browser with a salt that changes daily (no
   consent needed, but "returning visitors" goes away). Proposed: (b) until
   player points add a key for their own reason, then (a).
2. **Which database.** Proposed: **Neon free plan** (1 GB per project, 100
   compute hours a month, no card, Frankfurt region next to the Render
   server). Render's own free Postgres is deleted after 30 days; Supabase's
   free plan pauses after a week without use.
3. **Who builds it.** Proposed: the owner, like the other non-bot,
   non-mobile work.

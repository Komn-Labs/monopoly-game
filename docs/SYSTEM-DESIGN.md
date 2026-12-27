# System design

How Spinit is deployed, what the free plan allows, what we did about its limits,
and which risks are left. It describes what is live from `main`, not plans
(those are in section 8).

*Checked against the code and Cloudflare's pages on 27 December 2026.*

**Keep it true:** a pull request that changes the deployment or the system design
updates this document too (the rule is in [CLAUDE.md](../CLAUDE.md), "Git and pull requests").

Elsewhere: why it was designed this way is in [SPEC.md](../SPEC.md), Part 2; how the
code works in [ARCHITECTURE.md](ARCHITECTURE.md); how to set it up in the
[README](../README.md), "Deploying".

## 1. In short

- **One Cloudflare Worker**, on the free plan, serves the page and holds the game
  server, at https://spinit.komnlabs.com.
- **One Durable Object** is the game server: a small program with its own memory
  and its own SQLite storage. Every online room is in it.
- **Every browser runs the game.** The server puts moves in order, adds the random
  values, and refuses what the rules refuse.
- **There are no accounts, and no history is kept.** A room's data is deleted when
  it closes.
- **Games on one screen need no server** once the page is open.

## 2. What runs where

```mermaid
flowchart TB
  subgraph players["Players"]
    web["Browser<br/>page and game engine"]
    app["Android app<br/>the same page, packed"]
  end
  owner["Owner<br/>/admin page"]

  subgraph cf["Cloudflare, free plan"]
    files["Static files<br/>page, pictures, app update"]
    worker["Worker<br/>server/src/worker.ts"]
    subgraph object["One Durable Object, Western Europe"]
      game["Game server<br/>all rooms, in memory"]
      sql[("SQLite<br/>open rooms only")]
    end
  end

  discord["Discord<br/>players' reports"]
  turn["Cloudflare TURN relay<br/>NOT ACTIVE"]

  web -->|"page and files"| files
  web <-->|"/socket, WebSocket"| worker
  app <-->|"/socket, WebSocket"| worker
  app -->|"new game files"| files
  owner -->|"/admin/api, with a key"| worker
  worker <--> game
  game <-->|"save, and read at start"| sql
  game -->|"webhook"| discord
  game -.->|"asks for a password"| turn

  classDef off stroke-dasharray: 5 5,color:#777
  class turn off
```

| Part | What it does | Where |
| --- | --- | --- |
| Static files | The page and pictures. Sent without running the Worker, so they are free and unlimited | `client/dist`, `client/public/_headers` |
| Worker | Answers `/socket`, `/health` and `/admin/api/*`, and gives room links the page. Refuses other sites' pages and wrong admin keys | `server/src/worker.ts` |
| Game server | Connections, rooms, the turn clock, chat, limits. It does one thing at a time | `hub.ts`, `connections.ts`, `rooms.ts`, `clock.ts` in `server/src/` |
| Storage | The open rooms: names, seats and their tokens, settings, moves, written messages | `server/src/saving.ts` |
| Discord | Gets players' reports, in a private channel | `server/src/reports.ts` |
| TURN relay | Would carry live voices that can't, or mustn't, go directly | `server/src/relay.ts` |

**Settings.** All are secrets of the Worker; none is in the code.

| Secret | Needed? | Without it |
| --- | --- | --- |
| `MOVE_KEY` | Yes | The deploy fails, and the version before stays live |
| `ADMIN_KEY` | No | There is no admin page |
| `REPORT_WEBHOOK_URL` | No | Players are told that their report couldn't be sent |
| `TURN_KEY_ID`, `TURN_KEY_SECRET` | No | No live voice chat in public rooms (section 7) |

## 3. From a change to the live game

```mermaid
flowchart LR
  pr["Pull request"] --> ci{"CI passes and<br/>owner reviews?"}
  ci -->|"no"| pr
  ci -->|"yes"| main["Merge to main"]
  main --> build["Workers Builds<br/>npm run build"]
  build --> deploy["npx wrangler deploy"]
  deploy --> live["Page and server live together<br/>the game server restarts"]
  main -.->|"by hand, only when wanted"| android["Android release workflow"]
  android --> play["Google Play"]
```

- **Merging to `main` updates the live game**, whatever changed, also only a document.
  Until the public launch that is on purpose (SPEC.md Part 2, E).
- The page and the server go live together, so their versions always match. If the
  rules changed, open pages are asked to reload.
- **Each deploy restarts the game server.** Games stop for some seconds, then come back
  (section 5). Better not merge while people play.
- CI runs five jobs (`.github/workflows/ci.yml`): typecheck, tests and build; project
  rules; full games; the browser check; the online check.
- The Android app is released by hand ([ANDROID.md](ANDROID.md)). It fetches changed
  rules by itself.

## 4. One move, from a click to every screen

```mermaid
sequenceDiagram
  participant A as Player A's browser
  participant S as Game server
  participant D as SQLite
  participant B as Other browsers

  A->>S: game:move (for example, roll)
  S->>S: Check speed and size, then read it
  S->>S: Add number and random value, try it with the engine
  alt The rules refuse it
    S-->>A: Refused, with the reason
  else Allowed
    S->>D: Save the move (one row)
    S-->>A: Accepted
    S->>A: The move
    S->>B: The move
    Note over A,B: Each browser applies the same move with the same engine
  end
```

- What is sent waits until the move is stored, so nobody sees a move that a restart
  could lose (unless saving has stopped: section 6).
- No message carries the state of the game. The same moves in the same order give
  every browser the same game.

## 5. When the server restarts

It restarts with each deploy, when Cloudflare decides to, and a minute or two after
the last player disconnects.

```mermaid
flowchart TD
  start["The game server starts"] --> read["Reads the saved rooms<br/>everyone is away"]
  read --> back["Pages connect again<br/>each proves its seat with its token"]
  back --> more{"Does a browser have<br/>more moves than the server?"}
  more -->|"no"| on["The game goes on"]
  more -->|"yes, saving had stopped"| copy["The browser sends its copy"]
  copy --> signed{"Did this server<br/>sign its moves?"}
  signed -->|"yes"| on
  signed -->|"no"| refuse["The copy is refused"]
```

A room closes when its last player leaves, or after 10 minutes with nobody connected
(`EMPTY_ROOM_MS`). Its data is then deleted. Cloudflare can restore the storage to
any moment of the last 30 days, and that can't be turned off.

## 6. The free plan's limits, and what we do about them

Daily limits start again at 00:00 UTC. The reasons for each number are in SPEC.md
Part 2, D.

| Limit | Free plan | Past it | What we do |
| --- | --- | --- | --- |
| **Rows written** | 100,000 a day | **The game server can't start** until the next day | Saving stops at 80,000 (`MAX_ROWS_A_DAY`) and games go on in memory. One room may use 5,000, one internet address 20,000. A move is one row |
| **Memory** | 128 MB, for all rooms together | The server restarts | At most 100 rooms (`MAX_ROOMS`), 20 from one address, 16 MB of voice messages, 15 MB of saved rooms and 2 MB for one |
| **Running time** | 13,000 GB-s a day | Online play can fail until the next day | One object awake all day uses about 11,060, so there is only one. With nobody connected it stops |
| **Requests to the game server** | 100,000 a day | Online play can fail until the next day | Each kind of message has a speed limit (`limits.ts`). The room list isn't asked for while the page is hidden |
| **Requests to the Worker** | 100,000 a day, 10 ms of processor time each | Connecting and room links fail | Files don't run the Worker. It only checks and passes on |
| **One thing at a time** | One object, about 1,000 requests a second at most | Every game waits | A message's name and length are checked before it is read. Long ones are limited for each address (`LONG_TEXT`) |
| **Storage** | 5 GB for the account; 1 GB for one object, though another of Cloudflare's tables says 10 GB | Nothing more can be saved | Never near it: 15 MB at most, and closed rooms are deleted |
| **Logs** | 7 days, 0.5 GB a day | New logs are dropped | Our own lines are only about problems, and name no player. Cloudflare's hold each visitor's internet address and browser type |
| **Builds** | 3,000 minutes a month, one at a time, 20 minutes each | Merges don't go live | Only `main` is built |
| **Files** | 25 MB for one, 20,000 in all | The deploy fails | `scripts/pack-app.ts` stops the build if the app's file is too large |

**Not known:**

- **How many players fit.** It was never measured. Do a load test before inviting the public.
- **How messages count.** For billing, Cloudflare counts 20 incoming messages as one
  request. It doesn't say whether the free limit does too: that is the difference between
  about 100,000 and 2 million messages a day.

## 7. Risks

### Still open

| Risk | What happens | What would solve it |
| --- | --- | --- |
| **Live voice chat doesn't work in public rooms on the free plan** | Players there read "Live chat isn't available in public rooms right now". In private rooms it works only between browsers that can connect directly, so some players on mobile data can't join in. Written chat and voice messages work everywhere | The relay's key (below) |
| **One game server for everyone** | If it is slow, overloaded or restarting, every game is | One object per room, after a load test (section 8) |
| **A busy day uses up a daily limit** | Online play can stop until 00:00 UTC. The page and one-screen games go on | The paid plan |
| **Someone with many internet addresses** | Our limits count for each address. Several together can use up the day's rows or slow the server down | Partly handled: saving stops before the hard limit |
| **Merging goes straight to the live game** | There is no test site, so a mistake that CI misses reaches players at once | A test site, and releases by hand from the public launch (SPEC.md Part 2, E) |
| **GitHub doesn't enforce the checks** | Its free plan has no branch protection for a private repository. A failing pull request could be merged | We keep to it by hand, until the plan is upgraded |
| **Nobody is told when something breaks** | Errors are only in Cloudflare's logs, for 7 days | Step 9.4, Monitoring |
| **Changing or losing `MOVE_KEY`** | Browsers' copies of games from before are refused, so a game that wasn't saved can't come back after a restart | Keep it in a password manager, and never change it |
| **One company, one place** | If Cloudflare is down, so is online play. Players far from Western Europe wait longer for each move | Accepted for now. Only `worker.ts` knows Cloudflare, so the rest can move |

**Why live voice chat needs the relay:**

```mermaid
flowchart LR
  subgraph private["Private room: friends"]
    a["Browser A"] <-->|"voices go directly,<br/>if both networks allow it"| b["Browser B"]
  end
  subgraph public["Public room: strangers"]
    c["Browser C"] -.->|"only through the relay"| r["TURN relay<br/>NOT ACTIVE"]
    r -.-> d["Browser D"]
  end
```

Browsers that connect directly can see each other's internet address. That is fine
between friends but not between strangers, so in a public room the server refuses a live
chat without the relay (`call:join` in `server/src/connections.ts`). The code is ready
and needs `TURN_KEY_ID` and `TURN_KEY_SECRET`. When we set it up, it needed a paid plan
(27 December 2026). Cloudflare's price list has 1,000 GB a month free, then $0.05 per GB.

### Handled

| Risk | How |
| --- | --- |
| A restart loses the games | Rooms are saved, and browsers have copies (section 5) |
| Saving fails or reaches its limit | Games go on in memory. What was missed is saved with the next change that can be |
| A player cheats with a changed page | The server tries each move with the same engine, supplies the random values and signs every move |
| A player floods the server | Limits for each connection and each address. 100 refused messages in 10 seconds end the connection |
| Someone guesses a private room's code | 6 letters. 10 wrong codes a minute for a connection; for an address 30 at once, then 10 a minute |
| Another website uses our server or shows our page in a frame | The Worker refuses its connections, and `client/public/_headers` forbids the frame |
| The admin page slows the games | It reads a short summary from memory every 5 seconds, and not while it is hidden. A wrong key never reaches the game server |

## 8. What comes next

**Planned, not live yet.** Add each to the sections above in the pull request that brings it:

- **A stats database** (Cloudflare D1) for the admin page's history, apart from the games'
  storage: step 14.2 and [ADMIN.md](ADMIN.md). It may write 10,000 rows a day, as we don't know
  whether D1 shares the 100,000 with the game server.
- **Notifications** (13.9), and the **iPhone app** (13.12).

**When the free plan is too small,** in this order:

1. **Load test**, to know what the limit really is.
2. **Workers Paid**, from $5 a month. It includes 400,000 GB-s of running time (our one
   object uses about 332,000 in 30 days), 1 million requests to objects and 50 million
   written rows a month. More is paid for. The memory stays 128 MB, and our own limits
   (`MAX_ROWS_A_DAY` and others) must be raised in the code.
3. **One object per room**, so that a slow room can't hold up the others and each has its
   own memory. This is a large change. Objects would have to sleep between moves: two that
   are awake all day already need more than the free running time.

## 9. Sources

Cloudflare's pages, read on 27 December 2026:
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/),
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[Durable Objects storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/),
[static files](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/),
[builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/),
[logs](https://developers.cloudflare.com/observability/pricing/),
[TURN](https://developers.cloudflare.com/realtime/turn/faq/).

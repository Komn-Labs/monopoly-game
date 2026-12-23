# monopoly-game

A multiplayer, browser-based property-trading board game in the style of online
games like richup.io: players roll dice, move around a board, buy properties,
collect rent, trade, and try to bankrupt each other.

The board, property names, artwork and title will be our own: the mechanics are
a genre, but the names and look of existing games are not ours to copy. Pick a
final game name before publishing anything.

## Project layout

npm workspaces monorepo, TypeScript throughout:

```
shared/   @game/shared  Game engine: rules, types, board data, socket event types (no UI, no network)
server/   @game/server  Node + Express + Socket.IO; passes moves between players in online play
client/   @game/client  React + Vite UI: lobby, room, board
```

Today a game is played on one shared screen and runs in the browser. The plan
for online play is that every player's browser runs the shared engine, while the
server passes the moves around and never runs the rules (see
[SPEC.md](SPEC.md), Part 2).

## Commands

Run from the repo root:

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm install`       | Install all workspaces                                          |
| `npm run dev`       | Server on :3001 and client on http://localhost:5173 (proxied)   |
| `npm test`          | Engine and screen tests (Vitest)                                 |
| `npm run typecheck` | Type-check all packages                                         |
| `npm run check:games` | Play random games and check every action                     |
| `npm run check:full` | Play 100 games to a winner (a few minutes)                      |
| `npm run build`     | Build `server/dist` and `client/dist`                           |
| `npm start`         | Run the built server                                            |

## Running it like production

The page and the server are hosted apart: the page on Cloudflare Pages, the
server on Render ([SPEC.md](SPEC.md), Part 2, D says why). To try that on your
own computer, with the page on port 5174 and the server on 3001:

```sh
npm run build -w @game/server
CLIENT_ORIGIN=http://127.0.0.1:5174 MOVE_KEY=some-long-random-text npm start

# in another terminal
cd client
VITE_GAME_SERVER_URL=http://127.0.0.1:3001 npx vite build
npx vite preview --port 5174
```

Open http://127.0.0.1:5174: the page talks straight to the server on 3001.
http://127.0.0.1:3001/health answers `{ "ok": true, "version": "…" }`.

## Deploying

The game is live at https://monopoly-game-9ht.pages.dev; its server is
https://monopoly-game-ndw8.onrender.com (`/health` says if it is up).

Deploy both from the **same commit**: a page and a server of different game
versions can't play together (the page asks to reload until both are out).

**Until the public launch, both deploy by themselves from `main`**, so merging a
pull request updates the live game: Render builds the server (Render → Settings
→ Build & Deploy → Auto-Deploy), and the GitHub Actions workflow "Deploy the
page" (`.github/workflows/deploy-page.yml`) builds the page and uploads it to
Cloudflare. After a merge, check that both deploys succeeded (Render's Events,
and the Actions tab): if one fails, the versions can differ and online play
stops. Don't merge during a game: the server restarts (SPEC.md Part 2, E).

**Server: Render, free web service** (Node 24, from `.node-version`)

| Field | Value |
| --- | --- |
| Build command | `npm ci && npm run build -w @game/server` |
| Start command | `npm start` |
| Health check path | `/health` |
| `CLIENT_ORIGIN` | the page's address, e.g. `https://boardgame.pages.dev`; several separated by commas; no path |
| `MOVE_KEY` | long random text (at least 16 characters), never changed afterwards |

**Page: Cloudflare Pages, uploaded by GitHub Actions**

The Pages project `monopoly-game` was linked to the repository when it was
`RanaweeraYHGR/monopoly-game`. Since the move to Komn-Labs Cloudflare can't
build it, and a Pages project can't be pointed at another repository (only a
new project, with a new address, could). So `.github/workflows/deploy-page.yml`
builds the page and uploads it with Wrangler after every push to `main`, which
keeps the address. Cloudflare's own builds are off (the project → Settings →
Build → Branch control). **Never press "Disconnect" there**: it can't be undone.

The workflow's settings (repository → Settings → Secrets and variables → Actions):

| Setting | Kind | Value |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | secret | a Cloudflare API token with Account → Cloudflare Pages → Edit |
| `CLOUDFLARE_ACCOUNT_ID` | variable | the Cloudflare account id (in the dashboard's address); unset: no deploy |
| `VITE_GAME_SERVER_URL` | variable | the server's address, e.g. `https://boardgame-server.onrender.com`; read when the page is built, so a change needs a new build |

To deploy `main` again by hand: Actions → Deploy the page → Run workflow. Or
from your own computer (after `npx wrangler login`):

```sh
VITE_GAME_SERVER_URL=https://monopoly-game-ndw8.onrender.com npm run build -w @game/client
npx wrangler pages deploy client/dist --project-name monopoly-game --branch main
```

A new Pages project must be a **Pages** project, not a Worker: a Worker also
asks for a deploy command (`npx wrangler deploy`), which fails in this repository.

Room links (`/room/CODE`) work by themselves: Cloudflare Pages answers any
unknown address with `index.html` because the page has no `404.html`.

**Keeping the server awake:** Render's free server sleeps after 15 quiet
minutes. `.github/workflows/keep-awake.yml` pings it every 12 minutes in the
playing hours, set by repository **variables** (Settings → Secrets and
variables → Actions → Variables; not secrets, which a job's `if` can't read):

| Variable | Value | Unset |
| --- | --- | --- |
| `KEEP_AWAKE_URL` | the server's address, e.g. `https://boardgame-server.onrender.com` | nothing is pinged |
| `KEEP_AWAKE_START` | the hour the pings start, `0` to `23`, UTC | `13` |
| `KEEP_AWAKE_END` | the hour they stop, `0` to `23`, UTC (an END lower than START goes past midnight) | `19` |

Each hour costs about 155 of the monthly Actions minutes; the default 6 hours
about 930. Changing a variable takes effect at the next ping, with no commit.
Outside the hours the first player waits about a minute, and the page says the
server is waking up.

## Status

A whole game can be played on one screen, from setup to the results page:
buying, rent, building, mortgages, auctions, trading, debts, bankruptcy and
winning. Online play works too: friends join a room from a link and play, or
watch, on their own computers. It is live at
https://monopoly-game-9ht.pages.dev, for testing with friends before the public
launch (Phase 9).
See [ROADMAP.md](ROADMAP.md) for the full plan and progress, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code works.

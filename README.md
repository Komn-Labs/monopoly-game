# Spinit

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
server/   @game/server  Cloudflare Worker (WebSockets); passes moves between players in online play
client/   @game/client  React + Vite UI: lobby, room, board
```

Today a game is played on one shared screen and runs in the browser. The plan
for online play is that every player's browser runs the shared engine, while the
server puts the moves in order and passes on those the same engine allows (see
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
| `npm start`         | Run the built game, page and server, on http://localhost:3001    |

## Running it like production

The page and the server are one Cloudflare Worker ([SPEC.md](SPEC.md), Part 2, D
says why). Cloudflare's own runtime runs it on your computer too; no account is
needed and nothing is sent to Cloudflare:

```sh
npm run build
npm start
```

Open http://localhost:3001. http://localhost:3001/health answers
`{ "ok": true, "version": "…" }`. `npm run check:worker` checks all this by itself.
With `npm run dev` the admin page (`/admin`) opens with the key `only-for-running-it-on-this-computer`.

## Deploying

`wrangler.jsonc` describes the Worker: the page's files, and the game server (a
Durable Object). Both go live together, so their versions always match.

**Until the public launch, `main` deploys by itself**, so merging a pull request
updates the live game. Better not merge during a game: the server restarts, and
the games stop for some seconds (SPEC.md Part 2, E). Cloudflare does it (Workers Builds). Once, in the Cloudflare dashboard:

1. Workers & Pages → Create → import the repository `Komn-Labs/monopoly-game`:

   | Field | Value |
   | --- | --- |
   | Project name | `monopoly-game` (must be the `name` in `wrangler.jsonc`) |
   | Production branch | `main` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |
   | Builds for other branches | off (a branch would need a game server of its own) |

   The Node version comes from `.node-version`. There are no build variables.
2. The Worker needs the **Secret** `MOVE_KEY`: long random text (`openssl rand -hex 32`),
   kept private and **never changed afterwards**, or games can't be restored after a
   restart. A deploy without it fails and leaves the version before live
   (`secrets` in `wrangler.jsonc`), and a server without it refuses to run: `/health`
   answers 503. So the very first deploy is by hand, with the key in a file you then
   delete: `npx wrangler deploy --secrets-file .env.key` (one line, `MOVE_KEY=…`; git ignores
   this name, so it can't be committed by mistake). Later:
   the Worker → Settings → Variables and Secrets. (A plain variable would be removed
   by the next deploy.)
3. The Worker → Settings → Domains & Routes → add the custom domain
   `spinit.komnlabs.com`. The `workers.dev` address is off (`wrangler.jsonc`).
4. The domain `komnlabs.com` → SSL/TLS → Edge Certificates → turn on **Always Use
   HTTPS**: browsers allow no microphone (voice messages) on a plain `http` page.
5. For live chat: Cloudflare dashboard → Realtime → TURN Server → create a key, then
   add its ID and its secret (shown only once) to the Worker as **Secrets**,
   `TURN_KEY_ID` and `TURN_KEY_SECRET` (Settings → Variables and Secrets, or
   `npx wrangler secret put TURN_KEY_ID`). Without them public rooms have no live
   chat, and in private rooms some players can't connect (SPEC.md Part 2, C3).
6. For players' reports (SPEC.md Part 2, C4): in Discord make a server with a private
   channel, then the channel's settings → Integrations → Webhooks → New Webhook → Copy
   Webhook URL, and add it to the Worker as a **Secret**, `REPORT_WEBHOOK_URL`. Keep it
   private: anyone who has it can write in the channel. If it leaks, delete the webhook
   and make a new one. Without it players are told that their report couldn't be sent.
7. For notifications (13.9): `npm run push:keys` prints a key pair. Put both into the Worker as
   **Secrets**, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (`npx wrangler secret put …`), and
   keep the private one nowhere else: who has it can send notifications in the game's name.
   Once is enough; if it leaks, make a new pair, and players' browsers change to it the next
   time they are in a room. Without them the page doesn't offer notifications.
8. Open https://spinit.komnlabs.com/health, then play a game in two browsers.

If Cloudflare refuses the repository because another account uses it (the old
Pages project is still linked to it): deploy by hand as below, try the game there,
then delete the old Pages project and connect the repository.

To deploy by hand from your computer: `npx wrangler login`, `npm run build`,
`npx wrangler deploy`.

**The admin page** shows the rooms and games that are open now ([docs/ADMIN.md](docs/ADMIN.md)). Once: make a
key with `openssl rand -hex 32`, keep it in a password manager, and add it to the Worker
as a **Secret**, `ADMIN_KEY` (Settings → Variables and Secrets; at least 24 characters). Then open
https://spinit.komnlabs.com/admin and give the key. Whoever has it sees every open
room; if it leaks, change the secret, which locks everyone out. Without it there is no
admin page and the game runs as always.

**The stats database** holds the admin page's numbers, in Cloudflare's own database, D1. Once,
**before** the first deploy that has it, in **the same Cloudflare account as the Worker**:

1. In that account's dashboard: Storage & databases → D1 → Create database. Name:
   `spinit-stats`. As its data location choose the **jurisdiction European Union**: it can't be
   changed afterwards. (By hand instead: `npx wrangler whoami` must show that account, then
   `npx wrangler d1 create spinit-stats --jurisdiction eu`.)
2. Put its id in `wrangler.jsonc` (`d1_databases`, `"database_id"`; done on 27 December 2026). The id is no secret.

The server makes the tables itself. The foot of the admin page says whether the database works.
Without one, or when it is down, the game runs as always and nothing is counted.

**The old hosting:** the server on Render is deleted. The old Pages project
(https://monopoly-game-9ht.pages.dev, a page with no server) can be deleted, and
so can the repository's `KEEP_AWAKE_…`, `VITE_GAME_SERVER_URL` and `CLOUDFLARE_…`
settings: nothing reads them.

## Status

A whole game can be played on one screen, from setup to the results page:
buying, rent, building, mortgages, auctions, trading, debts, bankruptcy and
winning. Online play works too: friends join a room from a link and play, or
watch, on their own computers. It is live at
https://spinit.komnlabs.com, for testing with friends before the public
launch (Phase 9).
See [ROADMAP.md](ROADMAP.md) for the full plan and progress, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code works.

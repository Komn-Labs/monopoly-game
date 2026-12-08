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
server/   @game/server  Node + Express + Socket.IO; passes moves between players (online play, not built yet)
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

## Status

A whole game can be played on one screen, from setup to the results page:
buying, rent, building, mortgages, auctions, trading, debts, bankruptcy and
winning. Online play is not built yet.
See [ROADMAP.md](ROADMAP.md) for the full plan and progress, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code works.

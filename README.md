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
server/   @game/server  Node + Express + Socket.IO; owns the game state, validates every action
client/   @game/client  React + Vite UI: lobby, room, board
```

The server is authoritative: clients send what the player wants to do, the
server runs it through the shared engine and broadcasts the new state.

## Commands

Run from the repo root:

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm install`       | Install all workspaces                                          |
| `npm run dev`       | Server on :3001 and client on http://localhost:5173 (proxied)   |
| `npm test`          | Engine unit tests (Vitest)                                      |
| `npm run typecheck` | Type-check all packages                                         |
| `npm run build`     | Build `server/dist` and `client/dist`                           |
| `npm start`         | Run the built server                                            |

## Status

Phase 1 (game engine) is done: all the rules for a turn (dice, moving, buying,
rent, tax, jail, cards) are built and tested in `shared/`. The browser still
shows the board with a dice demo; Phase 2 connects the screen to the engine.
See [ROADMAP.md](ROADMAP.md) for the full plan and progress, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code works.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A multiplayer, browser-based property-trading board game (genre: dice, buying,
rent, trading). Our own game: invent names, wording and art; never copy an
existing game's names, cards or look. The game is called **Spinit**
(`GAME_NAME` in `client/src/name.ts`; the Android and iPhone projects have their own copies, which tests compare, and the picture a shared link shows has the name drawn in it: a test fails until `npm run make:preview` draws it again). The repository and the
Cloudflare Worker keep their old name, and so do the browser's storage keys
(`boardGame.…`): changing those would make a second Worker and lose saved games.

## Read first

- **[ROADMAP.md](ROADMAP.md)**: the plan. "Where we are now" says what's done
  and what's next. Work one step at a time; each step has **Build** (what to
  write), **How** (notes, where written) and **Achieve** (how we check it).
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**: how the system works
  (state, actions, events, rules, randomness, tests). Read before changing code.
- **[docs/SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md)**: how it is deployed, with diagrams: the
  free plan's limits, what we do about them, and the risks. Read before changing the
  deployment, the storage or a limit.
- **[SPEC.md](SPEC.md)**: detailed specs. Read Part 2 (online design and
  hosting) before any server or online work.

## Layout and commands

```
shared/  @game/shared  Game engine: all rules, pure TypeScript, no UI or network
client/  @game/client  React + Vite screen (http://localhost:5173)
server/  @game/server  Cloudflare Worker (port 3001 in development); rooms, and relays moves for online play
```

`npm run dev` (server and client) · `npm test` · `npm run typecheck` · `npm run build`
· `npm run check:rules` · `npm run check:games` (the game checker, below)
· `npm run check:full` (100 games to a winner, about 3½ minutes)
· `npm run check:bots` (the bot tournament, under a minute; docs/BOTS.md, section 10)
· `npm run check:size` (what a phone downloads, against its budget; `--time` measures a slow phone)
· `npm run check:app` (installs, plays with the server off, changes to a new version: `client/src/app/`, about a minute)
· `npm run check:notify` (real notifications through Google's push service, needs the internet, about a minute and a half)
· `npm run check:browser` (a real game on the real page) · `npm run check:pr` (all of it, see below)

Node 24. There is no linter; `npm run typecheck` is the static check.

- One engine test: `npx -w @game/shared vitest run src/rules/rent.test.ts -t "station"`
- One screen test file: `npm run test -w @game/client -- src/game/log.test.ts`
- Watch mode: `npm run test:watch -w @game/shared` (or `@game/client`)

## How it fits together

- `applyAction` returns `{ state, events }`. Each action is an entry in `RULES`
  (`shared/src/applyAction.ts`): allowed stages, check, run. After every action
  it also releases prisoners whose fine is now paid and cancels impossible trade
  offers.
- A new action also needs a label in `ACTION_LABELS`, and a decision on whether
  a debt blocks it (`WAITS_FOR_DEBT`; forgetting this is not a type error).
- The screen keeps the engine's state (the truth) apart from a view that replays
  events one at a time. A new event needs handling in `client/src/game/`
  (`eventQueue.ts`, `describeEvent.ts`, and its sound or none in `sounds.ts`)
  as well as in the game checker.
- A change to the shape of `GameState` needs a higher `SAVE_VERSION`
  (`client/src/game/useLocalGame.ts`).
- How a game looks is its theme (`settings.themeId`). The host picks **Model city** (the
  default) or **Last Encore**, a rock tour with names and card texts of its own; one still being made goes in `UNFINISHED`
  (`shared/src/themes.ts`), and the pickers don't offer it. `styles.css` draws the
  plain page and `client/src/themes/game.css` every theme's game, with no colour of their own: a theme is values for their
  variables and a `Look` for the pictures; they are in `client/src/themes/<id>/` (docs/THEMES.md, section 7). The pages before an online game look the same for
  everyone (`screens/lobby.css`, always the Model city look; the home page has a look of its own, `screens/home.css`). No rule may read the theme.
  A theme's words (tile names, card texts, house, hotel, jail) are in `shared/src/themes/`, looked up with `tileName`,
  `cardText` and `wordsOf` (`shared/src/words.ts`): never write one into a message, as tiles in `BOARD` and cards in `CARDS` have no name.
- `lobby.css` and the game's style sheets load together, so a class styled in both changes both pages;
  `npm run check:rules` refuses it (give the lobby's its own name).
- **On a phone** (upright, or under 540 px high) the game screen has its own layout,
  always in Model city: one screen that never scrolls, sheets instead of side panels,
  tap the dice to roll (`game/usePhoneLayout.ts`, `themes/city/phone.css`). The setup
  page for a game on one screen has its own phone layout too (`.setup-phone`). A change
  to either must work there: `npm run check:browser -- --phone`.
  **A tablet** gets the computer layout, upright with the board on top, made for a finger where `pointer: coarse`
  (`themes/tablet.css`; tips open on a tap, `panels/TapTips.tsx`): `npm run check:browser -- --tablet`.
  Making every page work on phones and tablets, then an installable app, is
  Phase 13, the main target now: [docs/MOBILE.md](docs/MOBILE.md).
- **The Android app** is this same page packed with Capacitor (`client/android/`,
  `client/src/nativeApp/`, `npm run build:app`): the same pages, and games with bots play with no server.
  A page needing the server must still work without it there: [docs/ANDROID.md](docs/ANDROID.md).
  Merging never releases the app: the workflow **Android release** does, run by hand.
- **The iPhone app** is the same again (`client/ios/`, `npm run build:ios`): [docs/IOS.md](docs/IOS.md). It can only be built on a Mac, so the
  workflow **iPhone test build** plays it on a simulator (`client/ios/App/AppUITests/`) and builds it for a phone.
- The privacy policy and terms (`client/src/screens/LegalText.tsx`) say what the game
  keeps and sends. A change to that changes them too (SPEC.md Part 2, C5).
- **The admin page** (`/admin`, Phase 14, [docs/ADMIN.md](docs/ADMIN.md)): `client/src/admin/`, loaded only there, and
  `server/src/admin.ts`, behind the secret `ADMIN_KEY`. It only looks: it never changes a room or a game (only the owner's links for posts, `server/src/stats/links.ts`).
- `shared/` has no build step: the other packages import its TypeScript source,
  and relative imports end in `.js`.

## Rules that keep the design sound

1. **All game rules live in `shared/`.** The client and server never decide
   rules themselves: buttons come from `availableActions()`, changes come from
   `applyAction(state, playerId, action)`.
2. **The engine never changes the state it is given.** Rules run on a copy
   (`draft`) inside `applyAction`.
3. **Every cash change goes through `transfer()` / `payFee()`** in
   `shared/src/rules/money.ts`, which records a `payment` event. Never write
   `player.cash +=` anywhere else.
4. **All randomness comes from the game's own generator** (`state.rng`, via
   `rollGameDice`, `nextRandom`). Never use `Math.random()` in rules.
5. **Online, every browser runs the game; the server has no rules of its own**
   (SPEC.md Part 2). The server orders moves, says who sent each one and
   supplies random values; browsers apply them with `applyMove`, which seeds
   the dice and cards from the move's random value, so the state has no
   secrets. The server follows each game (it applies every move to its own
   copy, with the same engine) to run the turn clock (`server/src/clock.ts`), to call
   back players whose page is hidden (`server/src/notices.ts`), and to
   refuse a move the engine refuses: that one is answered to its sender, and not kept,
   sent or saved (`addMove` in `rooms.ts`). It never changes a move. When time runs out it sends its own move
   as `SERVER_ID` (`removePlayer`, `closeAuction`), which no player can send.
6. Keep `shared/` free of browser and Node APIs (its tsconfig has no DOM or
   Node types; e.g. use `clonePlain`, not `structuredClone`).

## How we finish a step

1. Build it; write tests (engine: unit tests next to the rule; see
   `shared/src/testUtils.ts` for `newGame`, `withRolls`, `play`, `atStage`,
   `ownEverything`, `giveSet`, `turnActions`, `deepFreeze`).
2. **Teach the game checker the new feature** (`shared/src/testing/gameCheck.ts`):
   - A new event or payment reason won't typecheck until it is added to the
     feature lists there; then the check fails until random games produce it.
   - Add a check in `checkEvents` that the event matches what changed (as for
     `built`), and any new fact about the state to `checkState`.
   - If no action can reach it yet, list it in `NOT_YET_POSSIBLE` with the step
     that makes it possible; remove it in that step.
   - If random games rarely reach it, add a game to `standardPlans` that does.
3. **Prove the tests catch bugs**: break the rule on purpose, check that tests
   and `npm run check:games` fail, restore.
4. `npm test`, `npm run typecheck`, `npm run build`, `npm run check:rules` and
   `npm run check:games` pass. For screen work,
   check it in a real browser too (see "Checking the page" below).
5. Tick the step in ROADMAP.md and update "Where we are now".
6. Commit and open a pull request (see "Git and pull requests").

## Before a pull request is merged: `npm run check:pr`

One command runs everything a pull request must pass and prints a table of
what passed: project rules, typecheck, tests, build, the game check, 100 full
games to a winner, the bot tournament, the download size, the app and notification checks, the browser check on a computer, a tablet and a phone, with and without bots, and of the admin page, and the worker and online checks (about 20 minutes; `--quick` is
shorter and is for working, not for merging; `--only phone` runs the checks with that in their name). CI runs the same checks as separate
jobs ("Typecheck, test and build", "Project rules", "Full games to a winner",
"Browser check", "Online check"); all of them must pass before a PR is merged (GitHub enforces
this only while `main` is protected, see "Git and pull requests").

`npm run check:online` plays a real online game in three browser tabs against the real
server: two people and three bots in a room, the two hear each other in the live chat, the host's tab closes mid-game, and the check
fails unless the other browser's bots play on and a watching tab shows the same game, as the admin page does (money for money). Then
the server restarts, and the page must come back to the game.

`npm run check:worker` (about 25 s) runs the built game in Cloudflare's own runtime and talks
to it over real WebSockets: addresses, game versions, another site refused, voice, and a
restart with the rooms saved and without.
The server's tests run in memory (`server/src/testing/lines.ts`), so run this after changing
`worker.ts`, `hub.ts` or `saving.ts` in `server/src/`, `shared/src/wire.ts`, `client/src/connection.ts` or
`wrangler.jsonc`. Only `worker.ts` may know Cloudflare. A method of `RoomStore` that changes a room ends with `save`; the first test in
`saving.test.ts` lists them all, so add a new one there.

`npm run check:browser` builds the page, starts the real server (`wrangler dev`), opens headless
Chrome and plays a real game by pressing the buttons a player would, for 90 s.
It also finishes a game made for it (`scripts/check-game-end.ts`): the results, the board, the results again.
It fails on any console error or script error, a game that stops moving, a
saved game that breaks the engine's state rules (the same `checkState` as the
game checker), money on a player's card that differs from the engine's, and a
reload that doesn't bring back the same game. `--theme city` plays in the Model
city theme; `--tablet` plays on a tablet, upright then sideways, opens a game's windows and plays two tablets online at 16 sizes, in the live chat too, with a trade at each (`scripts/check-tablet.ts`); `--phone` plays on a phone, at four sizes one after the other, and also fails if the page scrolls or a
part of the screen is cut off at any of them, then plays online on two phones (one makes a room, the other
joins by the invite link; taps of 44 px, the keyboard, the share sheet: `scripts/check-phone-online.ts`); looks at the pages outside a game (messages, a crash and the policy too; not "a new version is out") and goes from the home page to the results (`scripts/check-phone-pages.ts`); opens every window from a game made for it and uses it (44 px taps, a trade, owing money, Back: `scripts/check-phone-windows.ts`); leaves one of the phones away for 20 s three ways (hidden, connection dead, frozen) and checks it comes back caught up and told (`scripts/check-phone-online.ts`); pinches, drags, double-taps and long-presses the board with real touch events (`scripts/check-phone-gestures.ts`); `--bots` plays one person against bots and also fails if a
bot's turn shows buttons, a bot has no robot mark, or the bots don't carry on after a reload
(combine it with `--phone`); `--admin` instead plays an online game and opens every page of the admin page beside it (`scripts/check-admin.ts`: a new page of its menu is looked at by itself). It uses `CHROME_PATH`, any Chrome
on the path, or the cached Playwright one. When the browser check shows
something, `--keep` leaves its screenshots in a scratch folder.

A step that changes what the page shows or how a player plays should keep the
browser check passing; if the buttons it presses change (`PLAY_STEP` in
`scripts/browserTools.ts`, shared by both browser checks), update it. The online check
keeps several browsers in one room showing the same game (SPEC.md Part 2, H).

## The game checker and the pre-commit hook

`npm run check:games` plays whole random games (2–6 players, house rules, games
that start with colour sets) and checks every action: money against `payment`
events, the state's rules (buildings even and on whole sets, jail, decks, …),
that each event matches what changed, that rent equals `rentQuote`, that nobody
is stuck, that the screen's playback ends on the engine's state, and that a
game replays exactly from its seed. It takes about 15 s and prints a
report; on a problem it names the game, the action and a command to repeat it.
`--rounds 30` plays 30 times as many games (several minutes), `--verbose` lists
every feature, `--only "colour sets"` runs some games.

`npm run check:full` (`--full 100`) plays full games instead, from an ordinary
start until someone wins; a game with no winner is a problem. Their players play
to win and never give up. A fifth as many full games are played with bots (the
brain in `shared/src/bots/`) against those players, every action and every bot
promise checked, and they end with a winner or when only bots are left. The hook doesn't run it; CI does (job "Full games to a winner"). Run it
before pushing a change to rules about money, rent, building, debts,
bankruptcy or winning.

A **pre-commit hook** (`.githooks/pre-commit`) runs the project rules,
typecheck, tests and the game check, about 30 s, and stops the commit if any
fails. `npm install` turns it on (`git config core.hooksPath .githooks`). CI
runs the same checks, so `--no-verify` doesn't get a change merged.

## Git and pull requests

- **One branch and one PR per roadmap step**, e.g. branch `step-2.1-connect-engine`,
  PR title "2.1 Connect the engine". Branch from an up-to-date `main`.
- **The user reviews and merges each PR on GitHub before the next step starts.**
  Never merge PRs yourself. Before starting a step, `git pull` on `main` and
  check the previous step's PR is merged; if it isn't, ask.
- **Name the issue in the PR description:** `Closes #N` for the step's issue
  (find it with `gh issue list`), so merging closes it; a PR that does only
  part of a step says `Part of #N` and the last part says `Closes #N`.
- **Say where the PR differs from its issue.** If the PR builds something the
  issue doesn't ask for, leaves out something it does, or builds it another
  way (e.g. the design changed since the issue was written), list each
  difference under "Differs from the issue" in the description, so the issue
  and its PR together say what was really built.
- **Keep [docs/SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md) true.** A pull request that changes the
  deployment or the system design updates it in the same pull request: its diagrams, tables of
  limits and risks, and the date at the top. That means any change to:
  - `wrangler.jsonc`, `server/src/worker.ts`, `client/public/_headers` or `.github/workflows/`;
  - what is stored, or where (`server/src/saving.ts`, a new database);
  - a limit (`server/src/limits.ts`, `addresses.ts`, the `MAX_…` numbers in `rooms.ts` and `saving.ts`);
  - a service, secret or connection between parts that is added or removed;
  - the hosting, its plan, or how a release is made;
  - a risk that is solved, or a new one.

  If such a pull request leaves the document as it is, its description says why.
- **No Claude attribution**: no `Co-Authored-By` trailer in commits and no
  "Generated with Claude Code" line in PR descriptions. CI rejects both.
- **Changes to `main` go in only through a PR whose CI checks pass**
  (`.github/workflows/ci.yml`). No direct push and no force-push to `main`.
  GitHub enforces it: `main` is protected, with the five CI jobs named above as
  required checks, so keep their names. (On the Free plan this works only while the
  repository is public.) CI doesn't test the same files twice: see the top of `ci.yml`. Only merge
  commits are allowed (squash and rebase are off), and merged branches are
  deleted automatically. Fill in the PR template.
- **Merging to `main` puts the page and server live** at https://spinit.komnlabs.com (Cloudflare Workers Builds, README.md
  "Deploying"), and the restart stops running games for some seconds. Any change to the rules or messages in
  `shared/src` also gives a new game version (`scripts/gameVersion.ts`), so open pages are asked to reload.
- The repository is public: `Komn-Labs/monopoly-game` (moved from
  `RanaweeraYHGR/monopoly-game` on 22 December 2026; old links redirect).
  The git author is set for this repository only (GitHub noreply email).

## Pitfalls we have hit

- **Vite can serve an out-of-date `shared/` file** after many quick edits or a
  branch switch (symptom: blank page, e.g. `randomSeed is not defined` or "does
  not provide an export named …"). Fix: `touch` the file or restart `npm run dev`.
  Check the browser console (F12) first. If `touch` doesn't help and the user's
  dev server is running, don't restart it yourself: check against a fresh build
  instead (`npx vite build --outDir <scratch>/dist` in `client/`, then
  `npx vite preview --outDir <scratch>/dist --port 5174`). Vite refuses a second
  dev server, or two builds at once, for the same project (so not two browser checks at once).
  This also happens to `client/` files changed with the editing tools: before a
  browser check, compare what Vite serves (`curl http://localhost:5173/src/...`)
  with the file on disk, and `touch` any file that differs. A `git pull` or branch
  switch can also leave it stale, and sometimes `touch` doesn't help: then use
  the fresh-build check above. To compare the page with the engine there, run
  the check script with `npx tsx` and import `shared/src/index.ts` in Node.
- The user usually has `npm run dev` running in a VS Code terminal. Don't start
  a second copy: ports 3001 and 5173 will clash. Check with `ss -ltnp`.
- `withRolls()` finds a seed by search: ask for at most ~3 exact rolls at once.
  For longer sequences, call `withRolls` again before each roll.
- Tests about movement should land on "quiet" tiles (see `rules/roll.test.ts`):
  tax, card and Go to Jail tiles now have effects.

## Checking the page

A headless Chromium is cached at `~/.cache/ms-playwright/chromium_headless_shell-*/`.
Drive it over the DevTools protocol (Node's built-in `WebSocket`) to load
http://localhost:5173, read console errors and take screenshots. Its
`--screenshot` flag can hang because of the open connection to the server; use a
time limit or the DevTools protocol instead. Write the script's output to a file rather than
a pipe (a time limit that kills the script loses piped output), and stop the
browser it starts: a leftover one keeps its debugging port busy.

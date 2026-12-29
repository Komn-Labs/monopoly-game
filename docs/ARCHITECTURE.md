# How the system works

The state of the code after Phase 5 (game engine done, the browser runs it
for local play; auctions, trading, debts, bankruptcy, winning and the results
page work). Update this file when the design changes.

## The three parts

| Package | Folder | Job | Status |
| --- | --- | --- | --- |
| `@game/shared` | `shared/` | The game engine: every rule, plus types shared by client and server | In use; grows with each step |
| `@game/client` | `client/` | The screen (React + Vite) | Local hot-seat game on the real engine |
| `@game/server` | `server/` | Online play (Cloudflare Worker, WebSockets) | Rooms and games: orders the moves and adds random values; follows each game with the same engine, for the turn clock and to refuse moves the rules refuse, and sends its own moves (`removePlayer`, `closeAuction`, `openKick`) when time runs out; relays room chat (`chat:send`, not a move); limits the size and rate of every message, and with `MOVE_KEY` signs moves so a restored game can be trusted; has no rules of its own |

Rules are written once, in `shared/`, and run in the browser. Online (no screen yet,
[SPEC.md](../SPEC.md) Part 2), every player's browser applies the same moves in
the same order with the same engine, so they agree.

## The core idea: state + action → new state + events

```ts
applyAction(state, playerId, action)
  → { ok: true,  state: newState, events: GameEvent[] }
  → { ok: false, code: RejectionCode, reason: string }
```

- **state** (`GameState`) is the whole game as plain JSON-safe data.
- **action** (`GameAction`) is what a player asks for. *Turn actions* are just
  a type: `roll`, `buy`, `decline`, `payJailFine`, `useJailCard`, `endTurn`,
  `payTaxFlat`, `payTaxPercent`, `declareBankruptcy`.
  *Tile actions* also name a tile: `build`, `sellBuilding`, `mortgage` and
  `unmortgage`, e.g. `{ type: "mortgage", tileIndex: 5 }`. *Auction actions*
  are `{ type: "bid", amount }` and `closeAuction`; any player still in the
  game may take them, on or off their turn (`AuctionActionType`). *Trade
  actions* are `offerTrade` (`{ to, give, get }`) and the four that name a
  waiting offer (`OfferActionType`): `acceptTrade`, `declineTrade`,
  `cancelTrade` (`{ offerId }`) and `counterTrade` (`{ offerId, give, get }`).
- **events** (`GameEvent[]`) say what happened, in order. Screens animate them
  and write the log from them.
- The input state is never changed. Rules run on a deep copy (`draft`), so a
  rejected or failing action can't damage the game. (The one thing shared with
  the input is the points of `history`, which are never changed once written.)
- `playerId` is a separate argument: online, the server fills it in from the
  player's connection, so nobody can act as someone else.

Entry points (all exported from `@game/shared`):

| Function | Use |
| --- | --- |
| `createGame({ players, settings?, seed? })` | New game; throws `GameSetupError` with a readable message for bad setups |
| `applyAction(state, playerId, action)` | The only way to change a game |
| `availableActions(state, playerId)` | Which actions that player may take now: use it to choose which buttons to show. A tile action is listed when it is allowed on at least one tile |
| `actionTiles(state, playerId, type)` | The tiles a tile action (`build`, `sellBuilding`, `mortgage`, `unmortgage`) is allowed on now, from the same checks |
| `actionOffers(state, playerId, type)` | The waiting offers (ids) an answer or `cancelTrade` is allowed on now |
| `isTileActionType`, `isAuctionActionType`, `isTradeActionType`, `isOfferActionType`, `isTurnActionType` | Tell the four kinds of action apart (`TILE_ACTION_TYPES`, `AUCTION_ACTION_TYPES`, `TRADE_ACTION_TYPES`, `TURN_ACTION_TYPES`) |
| `minimumBid(state)`, `pendingAuction(state)` | The least the next bid can be, and the auction in progress (tile, highest bid, leader), or null |
| `AUCTION_MIN_BID`, `AUCTION_MIN_RAISE` | $2 for the first bid; each next bid at least $2 more than the highest |
| `findOffer(state, offerId)`, `checkOffer(state, from, to, give, get)`, `emptySide()` | The waiting offer with that id, if still there; why an offer can't be made (or null); a `TradeSide` with nothing in it |
| `amountOwed(state, playerId)`, `mustPayFirst(state, playerId)` | What a player still owes; whether the turn waits for their debt |
| `canRaiseMoney(state, player)`, `bankruptcyCreditor(state, playerId)` | Whether a house or tile is left to sell or mortgage; who would get their property in bankruptcy (null: the bank) |
| `totalValue(state, playerId)`, `winChances(state)`, `finalPlaces(state)` | What a player is worth; each player's estimated chance of winning; 1st to last once finished (else null). `turnLimit(state)` and `rankByWealth(state)` for the turn limit |
| `actionRejection(state, playerId, action)` | Why an action isn't allowed now (`{ code, reason }`), or null: the same checks as `applyAction`, to explain a disabled button |
| `getCurrentPlayer`, `getPlayer`, `getProperty`, `ownedTiles`, `activePlayers` | Lookups (`shared/src/selectors.ts`) |
| `MAX_JAIL_ROLLS`, `MAX_DOUBLES` | Failed rolls allowed in jail (3); doubles in a row that send you to jail (3) |
| `rentQuote(state, tile)` | What landing on an owned tile costs now and why (waived and why, doubled, houses, stations or utilities owned), or null if unowned. `chargeRent` uses the same answer, so tile details always match the rules |
| `ownsWholeGroup(state, ownerId, tileIndex)` | Whether a player owns a whole colour group |
| `mortgageValue(tile)` | What mortgaging a tile pays: half its price |
| `unmortgageCost(tile)` | What paying off a mortgage costs: 55% of the price, rounded up |
| `HOTEL` | The building count for a hotel (5); 0–4 are houses |
| `buildingSaleValue(tile)` | What selling a house or hotel pays: half the house cost |
| `tileName(state, tileIndex)`, `deckName`, `cardText`, `wordsOf(state)` | What this game calls things: its theme's names and words (`words.ts`). A tile in `BOARD` and a card in `CARDS` have no name or text |
| `BOARD`, `CARDS`, `STATION_RENT`, `UTILITY_MULTIPLIER`, `JAIL_FINE`, `PASS_START_BONUS` | Static game data |
| `isGameAction(value)` | Check untrusted input from the network, including that a tile action names a tile on the board |

## The game state

`shared/src/types.ts`

```
GameState
├── status               "playing" | "finished"
├── settings             starting cash, max players, auctions, doubleRentOnFullSet,
│                        holidayPot, collectRentInJail, themeId (how it looks; no rule reads it)
├── players[]            id, name, color, cash (never below 0),
│                        position (0–39), inJail, jailTurns (failed rolls, 0–2; 3 while the fine is owed),
│                        jailCards (decks the held cards came from), bankrupt
├── currentPlayerIndex   whose turn it is
├── turn                 number, doublesCount, lastRoll, rollAgain, stage
├── properties{}         per ownable tile index: owner, buildings (0–4 houses, 5 = hotel), mortgaged
├── holidayPot           money waiting on the Holiday tile
├── offers[]             trade offers waiting for an answer, oldest first: id, from, to, give, get
├── nextOfferId          the id the next offer gets (never reused)
├── debts[]              unpaid money, oldest first: from, to (player, bank or pot), amount, reason
├── winnerId             the winner once `status` is "finished": the last player left, or the richest at the turn limit (else null)
├── outOrder[]           bankrupt players, the first to go out first
├── history[]            win chances per turn: turn, chances[] (0–1, in player order)
├── rng      SECRET      random generator state (dice and card picks); online (6.3) dice and
│                        picks come from the server's random value instead (SPEC.md Part 2, C)
└── decks                per deck, the card ids not yet drawn this round, lowest first
```

`turn.stage` is what the game is waiting for:

```
awaitingRoll ──roll──► move and land
                          ├─ unowned ownable tile ─► awaitingBuyDecision ─buy─────────┐
                          │                                      └─decline─► (auctions on) auction ─closeAuction─┤
                          │                                                  (auctions off) ──────────────────────┤
                          ├─ Income Tax ─► awaitingTaxChoice ─payTaxFlat/payTaxPercent─┤
                          └─ anything else ───────────────────────────────────────────┤
                                                                                      ▼
                               rollAgain (doubles, not out of jail)? ─yes─► awaitingRoll
                                                                     └─no──► awaitingEndTurn ─endTurn─► next player
```

During the `auction` stage (`{ tileIndex, highBid, highBidderId }`) nobody
rolls, buys or builds; any player still in the game may `bid` or `closeAuction`.
The engine has no clock: whoever runs the countdown (the screen now; not yet
decided for online play) sends `closeAuction` when it runs out.

### Trade offers wait beside the turn

A player may send an offer (`offerTrade`) on their own turn while the game
waits for a roll or for the end of the turn, also from jail. It joins
`state.offers` and the turn goes on: offers are not a stage, and several can
wait at once. The player an offer is made to may `acceptTrade`, `declineTrade`
or `counterTrade`; the player who made it may `cancelTrade`. These work on
anyone's turn and at any stage, except that nothing is accepted during an
auction (the highest bidder mustn't trade away the money they bid). A counter
replaces the offer with one the other way round, under a new id, so an answer
meant for the old one can't land on it; it is the one way a player sends an
offer off their turn.

After **every** action `applyAction` runs `cancelImpossibleOffers`: an offer
that `checkOffer` now refuses (a tile changed hands or its set was built on,
the cash or jail card is gone) is removed with a `tradeCancelled` event that
carries the reason. It doesn't come back. Mortgaging a tile doesn't cancel an
offer. So every waiting offer can be accepted.

Accepting hands over everything at once: tiles change owner (a mortgaged tile stays mortgaged, no fee), cash moves
as two `trade` payments, and jail cards (a count: the first ones held) change
hands. Tiles in a colour set with any house or hotel can't be traded, giving
no cash is fine even below $0, and `trade` payments are not income for Income
Tax. The game checker holds the rules in its own words (`tradeProblems`), tries
invalid offers on purpose, answers offers at any point of a turn, and keeps its
own account of the waiting list from the events.

### Debts

`transfer` never takes a player below $0: they pay what they have (a
`payment`) and the rest joins `state.debts` (a `debtOwed` event). Whatever a
debtor receives is paid on at once, oldest debt first, as `payment` events with
`debt: true`; so a player who owes always has $0. "Every player" cards charge
in turn order after the player who drew, which decides who is paid first.

Debts are not a turn stage. While the player **on turn** owes
(`mustPayFirst`), `applyAction` refuses whatever plays on or spends (rolling,
buying, declining, building, ending the turn, …); `sellBuilding`, `mortgage`
and `offerTrade` stay open. A debt never meets a waiting buy or tax choice:
nothing charges the player on turn before one. Other players' debts stop
nobody.

### Bankruptcy

`declareBankruptcy` is open to the player on turn, outside auctions, while at
least two are left; one who owes a player only once `canRaiseMoney` is false.
The tiles go to `bankruptcyCreditor` (the player owed longest) with their
mortgages, or to the bank, cleared. Cash goes to the bank, jail cards are
cancelled (back from their deck's next round), debts from and to the player are struck off, a `wentBankrupt` event
says so and the turn passes. Bankrupt players stay in `players`, skipped by
turns, rent, cards, trades and auctions.

### Winning

A bankruptcy that leaves one player ends the game instead of passing the turn:
`status` is `"finished"`, `winnerId` is that player (who is left as the current
player, even if they owe), the stage is `awaitingEndTurn` and a `gameOver`
event follows `wentBankrupt`. Every action is then refused (`gameOver`).
`finalPlaces` ranks the winner first, then the others from last out to first.

**The turn limit** ends a game nobody can lose (two players with hotels on
every tile and more money than the other can ever take): each player who started
gets `TURN_LIMIT_PER_PLAYER` (200) turns, so the limit is `turnLimit(state)`,
200 times the players who started. When `endTurn` finds the turn number at the
limit, the game ends instead of passing the turn: a `turnLimitReached` event,
then `gameOver` for the richest player still in (`rankByWealth`: total value,
then cash, then the earlier seat). Nobody is out, so waiting trade offers are
cancelled (`tradeCancelled`, "The game is over") and `finalPlaces` puts those
still in below the winner, richest first, then those who went out. A
bankruptcy on the last turn that leaves two or more ends the game the same way.
The screen tells a game that ended this way from a win by the last player
(`endedAtTurnLimit`). The state has no new field: such a game is a finished one
with more than one player not bankrupt.

**Only bots left:** `Player.bot` marks a computer player (docs/BOTS.md). After every action `applyAction` calls `endIfOnlyBots`: if the game is still playing and everyone still in is a bot, an `onlyBotsLeft` event and `gameOver` for the richest follow, placed as at the turn limit. No other rule reads the flag.

`winChances` is an estimate: each player's share of everyone's strength, where
strength is `totalValue` plus the rent expected from the other players over
`RENT_LAPS` laps (never below 0). `history` gets a point of it when the game is
created, at every turn start (`endTurn`) and when the game ends, so the end
screen can draw it. No event carries these points: read them from the state.

**Leaving jail.** Doubles let the player out and move them. `payJailFine` and
`useJailCard` pass the turn at once, without moving. A third failed roll
charges the fine: paid in full, the player leaves without moving and the turn
passes; otherwise they stay (`jailTurns` is 3) and owe the rest. After every
action `leaveOncePaid` lets them out once nothing is owed, whoever's action
brought the money, and passes the turn.

Going to jail and landing on Holiday always set `awaitingEndTurn`. A player
who landed on Holiday without doubles has `onHoliday` set; `endTurn` skips them once (a
`turnSkipped` event) and clears it.

## How an action is checked

`shared/src/applyAction.ts` has one table entry per action: the stages it's
allowed in, extra checks, and the rule that runs. Checks run in this order; the
first failure is the rejection:

1. `invalidAction`: not a known action
2. `gameOver`
3. `unknownPlayer`, `bankrupt`
4. `notYourTurn` (skipped for auction actions, which any player may take, and for
   answering or withdrawing a trade offer, which is for that offer's players)
5. `wrongStage`: e.g. buying when nothing is for sale
6. `notAllowed`: money owed first (see Debts), then the rule's own check, e.g.
   not enough cash, not in jail

`availableActions` and `actionRejection` run the same checks, so buttons,
their explanations and the rules always agree.

## Where each rule lives

`shared/src/rules/`

| File | Rule |
| --- | --- |
| `roll.ts` | Rolling: normal roll, doubles, three doubles → jail, rolling in jail |
| `dice.ts` | `rollGameDice`: dice from the game's generator |
| `move.ts` | Moving forward (with the $200 Start bonus), moving to a tile, moving back |
| `landing.ts` | `resolveLanding`: what the tile landed on does |
| `buying.ts` | Offer, buy, decline |
| `building.ts` | Building houses and hotels (whole set, nothing mortgaged, evenly, cash for the house cost) and selling them back (evenly, half the house cost) |
| `auction.ts` | Auctions: starting one when a tile is declined, bids (minimum, raise, cash limit), closing it (winner pays the bank and gets the tile, or the bank keeps it) |
| `trade.ts` | Trades: the offer's checks (people, cash, jail cards, tiles owned and not in a built-on set), making, accepting, declining, cancelling and countering an offer, and cancelling the ones that stop being possible |
| `mortgage.ts` | Mortgaging an owned tile with no buildings in its set (50% of the price, any cash) and paying it off (55%, needs the cash) |
| `rent.ts` | Rent for properties (full set, houses, hotel), stations, utilities; waivers |
| `tax.ts` | Tax tiles (a flat tax, or Income Tax's choice of $200 or 10% of `incomeThisRound`, which starts at the starting cash for each player's first round); Holiday (the pot, and missing the next turn unless on doubles) |
| `jail.ts` | Going to jail, paying the fine, using a jail card |
| `drawCard.ts` | Drawing a card and applying its effect |
| `money.ts` | `transfer` and `payFee`: **every cash change goes through here**; records what can't be paid as a debt, pays debts from money received, and counts each player's `incomeThisRound` |
| `debt.ts` | What a player owes, when the turn waits for it, and who a bankrupt player's property would go to |
| `bankruptcy.ts` | Declaring bankruptcy: who may, where everything goes |
| `winning.ts` | Ending the game, final places, total value, win chances and their history |
| `stage.ts` | What the turn waits for after a move |
| `turn.ts` | Ending the turn, skipping players on holiday |

Static data: `board.ts` (40 tiles), `cards.ts` (what the 16 Surprise and 16
Treasure cards do), `config.ts` (settings and constants), `themes/` (what each
theme calls the tiles, cards, buildings and jail; no rule reads them).

`shared/src/bots/` (Phase 12, docs/BOTS.md) is a player, not a rule:
`chooseBotMove(state, botId, personality, random)` in `brain.ts` picks the
move a computer player makes now from `availableActions`, `actionTiles` and
`actionOffers`, with its own `random` (never `state.rng`); `value.ts` says
what a tile is worth to a player, the rent it can see coming and the money it
could raise; `personality.ts` holds the four styles and the skill that sets
how often it makes a small mistake. No rule reads anything in it.

## Events: what the screen does with each one

| Event | Meaning | Screen (Phase 2) |
| --- | --- | --- |
| `turnStarted` | Next player's turn | Highlight that player |
| `diceRolled` | Dice result, and whether it was doubles | Dice animation |
| `moved` | From → to; `steps` is negative when moving back | Move the piece tile by tile |
| `payment` | `from` → `to`, `amount`, `reason` (`passedStart`, `landedOnStart`, `purchase`, `rent`, `tax`, `jailFine`, `card`, `holidayPot`, `building`, `buildingSale`, `mortgage`, `unmortgage`, `auction`, `trade`, `bankruptcy`); accounts are player ids, `"bank"` or `"pot"` | Update cash; floating "+$200" / "−$4" |
| `debtOwed` | `from` couldn't pay it all and owes `to` the `amount` (payments of debts carry `debt: true`) | Money shows below $0; badge saying who is owed; log |
| `wentBankrupt` | `playerId` is out; `tiles` go to `creditorId`, or (null) back to the bank, cleared; their jail cards and debts are gone | Piece goes; "Bankrupt" on their card; owner marks change; log |
| `onlyBotsLeft` | The last person went out and only bots (`Player.bot`) are left; the game ends and the richest wins (a `gameOver` follows) | Log |
| `turnLimitReached` | The last turn is over (`turns`); the game ends and the richest wins (a `gameOver` follows) | Log; the results page says why |
| `gameOver` | `winnerId` won: the last player left (follows `wentBankrupt`) or the richest at the turn limit; the game is finished | The board names the winner; log |
| `bought` / `declined` | Ownership decision | Owner marker on the tile |
| `auctionStarted` | A declined tile goes up for auction (follows `declined`) | Auction window opens; log |
| `bidPlaced` | `playerId` leads with `amount` | Log; the countdown restarts |
| `auctionWon` | `playerId` owns the tile and pays `price` (a `payment` follows) | Owner marker; log |
| `auctionUnsold` | No bids: the tile stays with the bank | Log |
| `tradeOffered` / `tradeCountered` | `from` offers `to` what is in `give` (theirs) for `get` (the other's), waiting as `offerId`; a counter is the same from the answering player, and removes offer `replaces` | The list of waiting offers; log |
| `tradeAccepted` | The same offer was accepted: tiles and jail cards change hands (the cash follows as `trade` payments) | Owner markers; log |
| `tradeDeclined` / `tradeCancelled` | The offer's `to` turned it down; its `from` withdrew it, or (with a `reason`) it was cancelled automatically | The offer leaves the list; log |
| `built` | A house or hotel went up: the tile's new `buildings` (5 = hotel) and the `cost` | Log; buildings drawn in 3.6 |
| `soldBuilding` | A house or hotel was sold back: the tile's new `buildings` (a hotel leaves 4) and the `amount` paid | Log; buildings drawn in 3.6 |
| `mortgaged` / `unmortgaged` | A tile was mortgaged (`amount` paid out) or paid off (`cost`) | Log; greyed out in 3.6 |
| `rentWaived` | No rent: tile mortgaged or owner in jail | Log only |
| `wentOnHoliday` | Landed on Holiday; `missesNextTurn` (false on doubles) | Badge on the player; log |
| `turnSkipped` | A player's turn was skipped (back from holiday) | Badge goes; log |
| `drewCard` | `deck` and `cardId` (text in `CARDS[deck][cardId]`) | Card pop-up **before** the events that follow it |
| `wentToJail` | `reason`: `threeDoubles`, `goToJailTile`, `card` | Move the piece to Jail; jail badge |
| `stayedInJail` | Failed roll for doubles (`failedRolls`; 3 means the fine is still owed) | Log; "attempt 2 of 3" or "fine to pay" |
| `leftJail` | `how`: `rolledDoubles`, `paidFine`, `usedCard`, `thirdFailedRoll` | Remove the jail badge |

Every change to a player's cash or the pot has exactly one `payment` event, so
replaying the payments on the old state always gives the new cash. The
simulation test checks this after every action.

## Randomness

- `createGame({ seed })` seeds the generator (`shared/src/rng.ts`, sfc32,
  128-bit state). It rolls every dice and picks every card.
- Same seed + same actions = the same game, exactly. Without a seed, a random one is used.
- Nothing is shuffled. A deck (`state.decks`) holds the cards not yet drawn
  this round; `drawCard` picks one of them with the generator. When none are
  left, the next draw starts a new round with every card except a jail card a
  player holds (`freshDeck`). A used or cancelled jail card counts as drawn
  until then. So the deck tells which cards are left, never which comes next
  (SPEC.md Part 2, C).

## The local game screen (client)

`client/src/game/`

| File | Job |
| --- | --- |
| `useLocalGame.ts` | The one-screen game: holds it, calls `applyAction`, runs the auction countdown, saves to `localStorage` |
| `useOnlineGame.ts` | The online game: the room, then the game started from `game:started`; each `game:move` goes through `receiveMove` (`onlineMoves.ts`: `applyMove`, in `seq` order); `act` sends a move for `me`. The host's browser runs the auction countdown |
| `usePlayback.ts` | Plays each move's events on the view, one move after another (dice, hops, van, cards, log, sounds, trade news, celebration); used by both games |
| `sounds.ts` | What each sound is made of, and `soundOf`: the sound of an event on the screen of `me`, or none. `Spacing` puts the events of one moment one after another |
| `sound.ts` | Plays them with Web Audio (no sound files), the dice knocks and the siren; Sound on/off |
| `playMove.ts` | Plays one move on a `Stage` (the screen, or a pretend one in tests): dice, the way to the tile, van, cards, and each event's change |
| `timeline.ts` | `Timeline`: waits that end at moments worked out beforehand |
| `gamePlaying.ts` | `GamePlaying`, what the game screen needs from either game (`me`, `state`, `view`, `act`, …) |
| `eventQueue.ts` | Pure helpers: `applyEventToView` (one event onto the view), `hopPath`, `viewDifferences` |
| `describeEvent.ts` | One log sentence per event (or none, e.g. a purchase's payment) |
| `log.ts` | Log entries from events (sentence, player colour, turn heading), reading a saved log (the whole game is kept) |
| `actionLabels.ts` | Button text for each action, the jail prompt, the "what next" line, the buttons a debt holds back (`blockedByDebt`), the Space shortcut |
| `ActionBar.tsx` | The buttons under the dice (or the jail choices, or what is playing), the next-step line, Space |
| `JailControls.tsx` | A jailed player's choices, in place of the plain buttons |
| `viewer.ts` | Which player this screen plays (`me`: null on one screen, meaning every player; one seat online; `NOBODY` for a watcher) and `actsAs`, which decides whose buttons show |

**Themes.** `settings.themeId` says how a game looks (`THEMES` in
`shared/src/themes.ts`). It travels with the other settings, so every browser in a
room shows the same one; no rule reads it. Its words come from `wordsOf(state)` in
`shared/`: never write a tile's name, "house", "hotel" or "jail" into a sentence of the
game (`game/words.test.tsx` plays games in a made-up theme and finds it). `themes/ThemeRoot.tsx` puts it on the
page: `data-theme` on the root element, for the theme's style sheet, and
`useLook()` for its pictures. Players pick Model city or Last Encore
(`OFFERED_THEMES`; General, the first look, was removed on 22 December 2026). The
pieces stand over the board (`board/Pieces.tsx`, placed by `board/standing.ts`)
instead of inside the tiles (each is a strip of 8 frames that plays while the piece
moves and always stops on the first; the dog and the cat have
motions of their own, in `client/src/dog/` and `client/src/cat/`: they sit, stand up, walk
up to 4 tiles or run further, turn on the corners, sit down again, and play a little while
they wait), the tiles wear the theme's icons, and every card is a `PictureCard`. How to add a theme:
[THEMES.md](THEMES.md), section 7.

`client/src/route.ts` reads the address (no router library): `/` is the home
page, `/local` the one-screen game (`/?seed=…` still opens it), `/room/CODE`
a room's invite link, `/privacy` and `/terms` only something to read (SPEC.md Part 2, C5), `/admin` the page of the people who run the game (below, "The admin page"). `App.tsx` opens the one-screen game for `/local` and online play
for the others; a room link without a seat there opens `screens/InviteScreen.tsx`
(a nickname, then Join, or watch once the game has started). Online, `screens/HomeScreen.tsx` is the home page (name, Quick
Play, and in the same place, one at a time, a new room, a code, the public room list from
`game/useRoomList.ts` and how to play; the helpers are in `game/rooms.ts`) over a scene of its own
(`HomeScene.tsx`, `home.css`), and
`screens/OnlineScreens.tsx` the waiting room, with the invite link to copy
(`InviteLink.tsx`; `game/copyText.ts` falls back to the old way of copying on
pages without the Clipboard API, such as http on the local network) and the house rules the host chooses (`RoomSettings.tsx`, plain text for everyone else),
the players as figures on a stage (`Stage.tsx`) and the theme (`RoomTheme.tsx`). Every page before an online
game is drawn in the Model city look (`LOBBY_THEME` in `App.tsx`), whichever theme the host picks for the game;
its styles are in `screens/lobby.css`, which may not style a class the game styles too (`check:rules`). A **watcher** (`room:watch`) gets
the same game screen with the viewer `NOBODY` (`viewer.ts`): no buttons, the
chat read-only, "Stop watching"; nothing is kept to come back to. Whatever goes wrong online has a screen
(`screens/ErrorScreens.tsx`, words in `game/problems.ts`): a room not found,
full or already playing (with Watch), being let go from a room, the server out
of reach; a banner while the connection is lost in a room or a game; and "You're
out of the game" for a removed player. `CrashGuard` (in `App.tsx`) shows a page
with Reload if anything crashes.

`client/src/screens/`: `SetupScreen.tsx` (choose players; shown when there's
no game) and `GameScreen.tsx` (the game). `App.tsx` picks one from
`useLocalGame().status` (`"setup"` or `"playing"`). `setupRows.ts` holds the
setup form's pure helpers and the player colours.

`client/src/panels/`: `PlayerPanel.tsx` (beside the board: each player's name,
cash, turn and badges, read from the view) with its pure helpers in
`playerSummary.ts` (each other player's card has a "⇄ Trade" button, working
when the engine lists `offerTrade` for the current player), `OffersPanel.tsx` (the waiting offers, each with who must answer, Open and Withdraw, and the news of offers that just ended), and `PropertiesPanel.tsx` under them (the current
player's tiles as small cards, a line per colour set, from `manageGroups`;
a click opens the tile). A set completed during play shines once on the
board and in the panel (`game/fullSets.ts`, `game/useNewFullSets.ts`).
`GameLog.tsx` (newest first, a heading per turn) is not shown during play; the
log is kept and saved for the results page.

`client/src/screens/ResultsScreen.tsx`: the full page of a finished game, with
its pure helpers in `client/src/results/resultsInfo.ts` (places, what the
winner holds, the graph's lines), the graph itself (`results/WinGraph.tsx`,
plain SVG; a name at the end of each line, a dash pattern per player and a
table, so colour is never the only clue) and `results/Confetti.tsx`. Places,
values and chances all come from the engine. `client/src/game/format.ts` formats money (`$1,500`, `−$40`).

`client/src/dialogs/`: `TradeDialog.tsx` (the trade builder: pick the partner, then two columns, what the current player gives and what they get, each with a cash box, a jail-card stepper and the owner's tiles to tick; it keeps only the draft: whether the offer can be sent is `actionRejection` on `offerTrade` every time it changes, its reason shows under the columns, and a tile the engine won't allow is greyed with its reason; the draft, the tile lists and the sentences are in `tradeInfo.ts`), `AuctionDialog.tsx` (the auction: the player in front with the price, a countdown, whose bid it is with a Pass link, three raise buttons, the tile card; amounts, refusals and the next bidder from `auctionInfo.ts`; only the countdown ends it, there is no end button), `BuyDialog.tsx` (opens when the engine waits for a buy
decision and no events are playing), `manageInfo.ts`
(the current player's tiles and their build, sell and mortgage buttons), `TileDetails.tsx` (opens on a click on a
tile or a property card; on the current player's own tile it also shows that
tile's build, sell and mortgage buttons from `manageRow`, and the rent row
charged now is highlighted from `currentRentRow`), `CardPopup.tsx` (the card being drawn), `TileCard.tsx` (a tile's price and rent table) and
`tileInfo.ts` (the rows and sentences these show, tested). The board takes
`properties` (owner bands, houses and hotels in the colour strip, mortgaged
tiles greyed out, all drawn by `board/Tile.tsx` from the view) and
`onTileClick` (tiles become buttons). `propertyStatus` in `board/theme.ts`
words what stands on a tile for labels and tooltips.

- **Truth and view.** The engine's state is the truth and is saved straight
  away. The screen draws a separate *view*: the old state with the events
  applied one by one, in step with the animation (dice shake, tile-by-tile
  hops, cash changes). When the events are played, the view becomes the truth.
- **Missing events show up.** In development the hook compares the played-back
  view with the truth (positions, cash, jail, owners, pot, current player) and
  logs a console warning if they differ. A client test replays thousands of
  random engine actions and requires no difference.
- Buttons come from `availableActions` and are hidden while events play.
  The action bar shows the turn actions (`available`). Tile actions are
  buttons in the tile details window; they come from `actionTiles` and their
  reasons from `actionRejection` (worded in `dialogs/manageInfo.ts`).
  `act` takes a turn action by name or a whole action.
- **Cards pause playback.** After a `drewCard` event the card is shown (`card`)
  for `CARD_MS` before the events after it play, so it is read before its effect.
  In a theme with pictures a flat tax is a card too, shown before it is paid. No
  player can close one sooner.
- **The same time on every screen.** How long a move takes depends only on the
  move and the theme (`game/playMove.ts`): the dice take their time and their
  tumble from the game's random state after the move (`showRandom`), and with
  reduced motion everything waits as long without moving. Waits are kept against
  a clock (`game/timeline.ts`), so a slow page catches up instead of falling behind.
  Never make a wait there depend on the browser, the player or `Math.random()`.
- **The auction countdown.** While the stage is `auction` the hook runs a timer
  (`AUCTION_MS`, 10 s) keyed on the stage's highest bid and bidder: each new
  bid restarts it, and when it ends the hook sends `closeAuction`. The engine
  has no clock. `act(action, playerId)` lets anyone bid, because on one screen
  every player has their own bid buttons.
- **Trade offers.** `OfferDialog.tsx` shows one waiting offer: what each side
  gives, Accept, Change offer and Decline for the player asked, and the
  sender's cancel. Change offer is the trade builder (`TradeDialog` with
  `answering`) and sends `counterTrade`. A new or changed offer pops up by
  itself, once (`nextPopup`: ids only go up, and offers already waiting when
  the screen opens don't count), when no other window is in the way; closing
  it sends nothing. Offers can't be opened during an auction, because any
  action would restart the countdown. How offers ended is told beside the
  board (`newsAfter`). The logic is in `dialogs/offerInfo.ts`.
- **A place for sale.** The player deciding gets `BuyDialog`. In a theme with
  pictures the others see the same card without buttons (`WatchedSale`; when is in
  `dialogs/buyInfo.ts`). Nothing opens by itself after buying.
- **The police van.** Before a `wentToJail` event from the Go to Jail tile or a
  card is applied, the hook drives a van (`van`) from the Jail to the player and
  back, the shorter way round the board, with its siren and engine
  (`startVanSound` in `game/sound.ts`: the engine idles while it waits).
  `vanTrip` in `game/policeVan.ts` plans it picture by picture: a frame of the
  owner's sheet for each tile, a turn at each corner, and turning to face you
  while it loads the player (`board/van/`). The board draws it
  (`board/PoliceVan.tsx`) with the carried player's character on the roof, and
  hides their piece. Pieces on its way stand aside on their tile while it is on
  it or next to it (`placePieces`' `vanAt`, `board/standing.ts`).
- **Sound.** `usePlayback` plays an event's sound as it puts the event on the
  view. Dice and steps follow the animation instead: `playDice` sets a knock at
  each time a die touches the table (`hits` and `drops` of its tumble). Online,
  money, turns and offers are heard only by the players they are about; on one
  screen (`me` null) all of them are. A browser allows no sound before the first
  click or key: what came before it is dropped, not saved up. `hush()` silences
  everything, also what is still to come (Sound off, or another game).
- **The log follows the playback.** An entry is added as each event plays, not
  when the engine returns, so the log never runs ahead of the board. It is
  saved separately (`boardGame.localGame.log`); a saved log that can't be read
  is dropped and the game still loads. A refresh during an animation keeps the
  final state but loses the log lines of the events not yet played.
- The seed is shown on screen and logged; `?seed=abc` in the address replays a
  game. A saved game that can't be read, or from an older `SAVE_VERSION` (5
  since 5.4), is dropped.
- **Debts.** The player panel shows cash less what is owed and a badge saying
  who is owed (`panels/playerSummary.ts`, `game/debtText.ts`). While the
  player on turn owes, the action bar says what to do and shows the turn
  buttons their debt holds back, faded (`blockedByDebt`: what the engine would
  offer with no debts). They stay pressable (`aria-disabled`): pressing one, or
  Space, plays nothing and flashes the money. "Declare bankruptcy" stands
  over the players (`panels/GameMenu.tsx`) and asks first.
  While it isn't allowed (someone else's turn, or owing a player with something
  left to sell) it is faded, and pressing it says why.
- **Questions** (`game/questions.ts`, `dialogs/QuestionDialog.tsx`) come before what
  can't be taken back: bankruptcy, a new game, and leaving a game still going.
  `GameScreen` keeps what was asked; `questionFor` gives the words, or null once
  there is nothing left to ask (the turn passed, the game ended), and then the
  window closes by itself. Never use the browser's `confirm`: it stops the whole
  page, online too.
- **The way out of a game** (`wayOut` in `game/turnText.ts`): Declare bankruptcy
  while the player is in the game, Leave game only after it, Stop watching for a
  watcher, and New game too on one screen. Anyone else leaves by closing the page,
  and the turn clock deals with it.
- **The end of a game.** Once the last move has played, `GameScreen` shows
  `ResultsScreen` in place of the board; "Look at the board" brings the board
  back with a "Show results" button. `celebrate` (and the tune) is set only
  when the game is won on screen, so a refresh shows the results quietly.
  `playAgain` starts a new game with the same players and settings; `App`
  keys `GameScreen` by `gameNumber`, so nothing carries over.

## Messages between browsers and the server

`shared/src/protocol.ts` types every message once, for both sides: the server's
`Hub` and the client's `socket` (`client/src/socket.ts`) use
`ClientToServerEvents` and `ServerToClientEvents`, so a wrong name or payload
is a type error (`server/src/protocol.test.ts`, `client/src/protocol.test.ts`).
`server/src/connections.ts` handles them with the `RoomStore`
(`server/src/rooms.ts`).

They travel over a plain WebSocket as `shared/src/wire.ts` says. The page's end is
`Connection` (`client/src/connection.ts`): it connects by itself, tries again
after a drop, and sends what was written meanwhile. It opens only while an online page
(home, invite, room) is on screen (`useServerConnection`, `client/src/socket.ts`) and closes
when the last one goes: a game on one screen opens no connection, makes no tries offline and
prints no errors. The server's end is the `Hub`
(`server/src/hub.ts`): the open connections and which room each is in. The hub
gets a `Line` for each connection and doesn't know what carries it: Cloudflare's
WebSockets when live (`server/src/worker.ts`), memory in the tests
(`server/src/testing/lines.ts`).

**Limits** count two ways. Each connection has its own (`server/src/limits.ts`), which reconnecting renews;
wrong room codes, open rooms, reports and long messages count for an internet address over all its
connections (`server/src/addresses.ts`), which it doesn't. A message's name and length are checked
before it is read (`GameSocket.receive`), as reading a long one holds up every game: a refused one costs
almost nothing. A copy of a game refused as too fast is sent again a little later (`sendCopy`).

**Rooms are saved** (9.7). `RoomStore` works from memory; each method that changes a
room saves it through `SavedRooms` (`server/src/saving.ts`) before it returns, so
before anyone hears of it. Storage holds named texts: `room/CODE` (the room, its
tokens, how its game began, when it was opened and began, since when it is empty), `chat/CODE`, and
`moves/CODE/000000` and on, 100 moves each. Only what changed is written: a move is
one row. It is read once, when the server starts (`loadSaved`): what can't be used is
deleted, everyone is away, and `connections.ts` gives up the seats and rooms nobody
comes back to. Saving that fails, or
stops at the day's limit or the limit of space, never stops a game. A move is kept with
only the fields its type has (`plainAction`), so nobody can fill that space with others.
Then the server may have fewer moves than a browser after a restart: `room:rejoin`
says how many the browser has, and is refused, so that the browser sends its longer
copy (`room:restore`), and again every ten seconds while the server is too busy for it (`sendCopy`).
`room:rejoin` also names the seat: its token proves it even to a server that lost the room
(`provesSeat`), so coming back never counts as a wrong room code. `Storage` is the object's own when live (`worker.ts`), memory in
the tests (`testing/storage.ts`).

**The admin page** (`/admin`, [ADMIN.md](ADMIN.md)) shows the open rooms to whoever has the secret
`ADMIN_KEY`. The Worker checks the key (`adminRefusal`, `server/src/admin.ts`) before anything reaches the
game server, which then answers from its memory (`liveAnswer`); it only looks, and players are sent none of
it. The page is `client/src/admin/`, a file of its own that only `/admin` fetches (`React.lazy` in
`App.tsx`), without a game connection or the game's pictures. **Open** on a room (`/admin/live/ABCD`, `RoomPage.tsx`) asks for that one alone
(`oneRoomAnswer`): the game the server follows, and its last 60 events, which `RoomStore` keeps beside it in memory (`Game.happened`; a restart makes them
again from the moves, without their times). What the two say to each other is in types,
`server/src/adminApi.ts`, not in `shared/`, whose every change asks open pages to reload. It asks every 5 s
(on its other pages less often), and not while it is hidden. Its numbers of the past are asked for every 5 minutes
(`useHistory`, `live.ts`), added up in `numbers.ts` and drawn as SVG in `Charts.tsx`, with no chart library. In development the key is `only-for-running-it-on-this-computer`
(`server/package.json`).
Each player's country comes from Cloudflare (`CF-IPCountry`, passed on by `worker.ts` as the address is) and is
kept by seat (`Countries`, `server/src/countries.ts`), in memory, for this page only: it is in no message to a player.
After a deploy the page can be new and the game server still the old one for a while, whose answers lack what is new: `AdminGuard.tsx`
then says so and tries again every 5 s, instead of the crash screen.

**Stats** (14.2). `Stats` (`server/src/stats/stats.ts`) counts how the game is used, for the admin page:
`connections.ts` tells it that a room was opened, and it holds the counts in memory and writes them together,
seldom, and soon after the last player leaves. Nothing waits for it. A write that fails or takes over 10 s is lost,
never repeated (it might be there already, and count twice), and logged once. The tables are numbered SQL
(`tables.ts`), run in order at first use: add one, never change one. The database is D1 when live
(`worker.ts`), and Node's own SQLite in the tests (`testing/statsDatabase.ts`).
Visitors (14.4, `stats/visits.ts`) are one row each while their day runs: a connection gets a `Visit`, which
hears of a seat, a game and its end, and the row's step only goes up. A day over for three hours is added up into the counts
and its rows and salt deleted, in one batch, so it can't count twice. `stats/history.ts` reads the days for the admin page: it runs in
the Worker, not in the game server. Games (14.5): `GameRecords` (`stats/games.ts`) writes a row when a game starts and
fills it when it is over, or when its room closes. What happened is counted then, by playing the moves again (`stats/retell.ts`), 500 at a
time so that other games go on. `Stats.keep` holds such statements until a write works, so they must be ones that can run twice.
A game whose end nobody saw is closed as `lost` after a day. `stats/gamesHistory.ts` adds the rows up for the admin page. What the page says of itself when it connects is `client/src/visit.ts`, also the code of the post whose link opened it (14.11). The owner's links are the only thing the admin page changes, and the Worker does it (`stats/links.ts`). Players who come back (14.12): `client/src/game/counted.ts` keeps the random number of those who agreed (with the terms, `game/terms.ts`) and didn't turn it off, the page says it when it is in an online game, and `stats/players.ts` keeps its hash. Its two messages are in `server/src/playerApi.ts`, not in `shared/`, for the same reason as `adminApi.ts`. Problems (14.8) are counted by kind and game version (`Stats.problem`): the hub, the rooms and the storage each have a plain callback for them, and know nothing of the stats.

A tab keeps its seat in `sessionStorage` (each tab is its own player), which a closed
tab loses. So each seat is also kept in `localStorage` for 10 minutes
(`client/src/game/seatKeeper.ts`, the longest the server keeps a room nobody is
connected to), and the home page, or the room's invite page, offers "Go back to your
game". The player has to ask: nothing takes a seat by itself, so a tab opened for a
second player stays a second player. A seat open in a tab is never offered in another:
each tab holds a Web Lock for its seat, which the browser lets go of when the tab
closes or crashes. The kept copy is the same token and moves, so it gives no more
than the tab had: the server still checks the token (`room:rejoin`, with a limit on
wrong guesses), the game holds no secret, and a seat taken in a second place tells the
first (`seat:replaced`). A kept seat is forgotten when the player leaves, when the game is
over, when the server says the seat or room is gone, and after 10 minutes. A connection lost
while getting back changes nothing: the next one asks for the seat again.

The page and the server are one Cloudflare Worker at one address (SPEC.md Part 2,
D), so the page connects to `/socket` on its own address, which Vite forwards to
the server in development. While not connected, `serverWait`
(`client/src/game/problems.ts`) moves from connecting to waking up to down, by
time alone (the free server on Render slept; this one doesn't), unless the
device says it has no internet (`navigator.onLine`, read by `useOnline`): then
it is "offline" at once, whatever the time, and the home, invite and "getting
back to your game" pages say so (`OfflineNote`) instead of "waking up". Only an
"offline" is believed: "online" just means some network is attached. The note
points to "Play on one screen", which `followLink` opens inside the page, so it
works with no internet; the count starts again, and the page connects by itself
(`socket.ts`), when the internet is back.

The loading page (`client/src/loading/`) shows those waits. `index.html` has a
plain HTML and CSS loader for the moment before the scripts arrive; React
replaces it. On the home and invite pages, which stay usable, `ServerNote`
shows a line while connecting and the wait panel (`WaitPanel.tsx`) while the
server wakes: a street of ten lots that builds itself as the progress bar
(`waitProgress.ts`: it follows the time waited, eases toward the end, and
fills when the server answers), the steps in the theme's words, the time and
what to expect, a tip made from the engine's own numbers (`loadingTips.ts`),
and "Lap the block", a little game with the real dice whose rules are the
game's in miniature (`lapGame.ts`). Getting back into your own game after a
reload gets the whole page (`LoadingScreen.tsx`). Before a page knows its
theme, it waits in the theme of the last game seen in this browser
(`lastLook.ts`, written by `ThemeRoot`).

**Pictures before the game** (8.8, 13.7). No page with a board or coins on it opens
before its pictures are here, so no card or coin appears without its picture. A theme
lists them in three parts: `Look.pictures`, what every game shows (the frame, the cards,
each piece's coin); `piecePictures(piece)`, what only a page with that piece shows; and
`laterPictures`, what no game shows in its first moments (the police van).
`picturesOf` (`loading/pictures.ts`) is the first part and the pieces on the page. They
are fetched six at a time, a failed one is tried three times, they are held on to, and
after 10 seconds people are let in whatever has come. `PicturesPage.tsx` shows the
progress, and stays an empty dark page for the first 0.3 s so a second visit doesn't flash.

- **The home page and the invite page need none of them and open at once.** Behind them,
  once they have all of their own, `usePicturesBehind` fetches what every game and the
  waiting room show, so a room opens sooner; not with the data saver.
- **A room and a game** wait for theirs (`WithPictures` in `App.tsx`). The list is settled
  as the page opens: a piece picked later doesn't close the room again.
- **A piece whose own pictures didn't come is its coin** (`usePicturesHere`,
  `loading/heldPictures.ts`), on the board too: a phone that opened the home page and then
  lost the internet has every coin, and no piece's own pictures. They are asked for again
  when the internet is back.
- **A game on one screen** starts only once its pictures are here, so bots don't play on
  unseen: a saved one before it is loaded, a new one when Start is pressed (`SetupScreen`).

The browser keeps every file in `/assets/` for a year without asking again
(`client/public/_headers`, read by Cloudflare): a changed file has a new name. A file in
`/assets/` that isn't there is a 404 that isn't kept (`server/src/worker.ts`): answered
with the page, as a room link is, the browser would keep that as the picture.

**What a shared link shows** (WhatsApp, Discord, Facebook; `client/src/linkPreview/`). Those sites
read the page's tags and run no scripts, so the build writes the tags into the page (the plugin
`linkPreview()` in `vite.config.ts`), and makes `room.html`, the same page with an invitation in its
tags, which the Worker sends for `/room/CODE` with the room's own address in `og:url`. The page in our apps has no tags. The words take the
name from `name.ts`; the picture, `preview.jpg`, has the name drawn in it, so its script
(`npm run make:preview`) also keeps the words inside the file, and a test fails when they aren't the
game's words any more. The picture's address changes with it, as those sites keep a picture by its
address. `check:worker` reads both pages and the picture as those sites do.

**The walking pieces' sheets** (`Look.motions`, 5.8 MB) come behind the setup page, the
waiting room and the game (`loading/sheets.ts`; each calls `useSheets` with its players'
colours). Those of this game's characters come first, two at a time; then the other
characters' pictures go into the browser's store, one at a time and at low priority, but not
with the data saver, on 2G, or if the pictures so far came slower than 1.5 Mbps. **On a phone
or a tablet only the others' still pictures**: the walk of a piece nobody picked is never
fetched. **With the data saver no piece walks**: each keeps its still figure. Nothing new
starts while the page is hidden or offline, and a file that never answers is given up after
90 s. Until its sheets are here (`useSheetsHere`) a piece shows its still figure, and on the
board it changes only between two trips. How long a move takes never depends on it, so
online every screen stays in step.
If the host picks a theme the first page didn't fetch, that theme's `pictures` come first.

| From | Message | Carries |
| --- | --- | --- |
| Browser | `room:create`, `room:join`, `room:leave` | name and player limit, or code and name; the reply gives the `Room` and your `seatId`. `room:join` also has a `ticket`, a secret the browser makes up: asking again with it, when the answer was lost, gives the seat the first request took |
| Browser | `seat:color` | `{ color }`: this seat's colour, before the start; everyone then gets `room:updated` |
| Browser | `room:settings` (host) | `{ settings }`: a change to the room's house rules or size, before the start; checked by `onlineSettingsProblem`; everyone then gets `room:updated` |
| Browser | `game:start` (host) | nothing: the game starts with the room's settings (`Room.settings`, `Room.maxPlayers`) |
| Browser | `game:move` | a `GameAction`; the reply's `seq` says the rules allow it and it was put in order; `against-rules` says why not, and then nobody else hears of it |
| Server | `room:updated` | the `Room`: seats (`id`, `name`, `color`), host, player limit, house rules (`settings`), whether the game started |
| Server | `game:started` | `GameStart`: seats in turn order, settings and seed, enough for `createGame` |
| Server | `game:move` | `Move`: `seq`, `playerId` (from the connection), `action`, `random` |
| Browser | `offer:looking` | the trade offer this player has open, or null; not a move, no reply |
| Server | `offer:looking` | `OfferLook`: who has which offer open, to the rest of the room, so the sender sees "👀 Bob is looking at it" |

- No message carries a `GameState`: every browser runs `applyAction` on the
  moves in `seq` order and works the state out itself (SPEC.md Part 2, C).
- A request that can fail ends with a reply callback and is answered with a `Reply`: `{ ok: true, … }` or
  `{ ok: false, error: { code, message } }`. `code` is an `ErrorCode` (the room
  store's `RoomErrorReason`s plus `bad-message`, `not-in-room`, `not-host`, …),
  `message` is shown to the player.
- `random` is a whole number below `MOVE_RANDOM_LIMIT` (2³²).
- A browser starts the game with `startOnlineGame(start)` and applies each
  move with `applyMove(state, move)` (`shared/src/online.ts`): it seeds the
  generator from the move's `random`, then runs `applyAction` for the move's
  sender. The server does the same on its own copy first (`addMove` in
  `rooms.ts`): a move the rules refuse, or that the engine fails on, isn't put in the
  list. A game begun before issue #243 has refused moves in its list; they change
  nothing in any copy. The server checks a start with `gameStartProblem` and a move's
  shape with `isGameAction`.
- The seat is the connection's: a `playerId` in a message is ignored. Until
  rejoining (6.5), a dropped connection gives up its seat.
- `server/src/connections.test.ts` plays 400 random moves with three browsers
  and checks they agree after every move.

### The game kept on the phone (13.8)

The built website is an app a phone can put on its home screen (`client/appFiles.ts` writes the manifest and the service
worker `/sw.js` as the page is built; not in development, and not in our Android and iPhone apps, whose files are on the phone).
The code is in `client/src/app/`:

- **`kept.ts`** (run by `worker.ts`) keeps each build in a store of its own. The page always opens from there, with or without
  internet, so an old page stays an old page until its new version is taken. A build is installed whole or not at all; the
  one before stays one more round, for a tab that still has it open. It never answers for `/socket`, `/health` or `/app/`.
- **`updates.ts`** is the page's side. A new version waits: `UpdateBar` says "New version" on every page but a game, and Update
  opens it. When the server runs other rules (`outdated`), the page can't play online, so `NewVersionScreen` changes to
  the new version by itself, once in each tab. If no new version comes, the kept page is forgotten and the next one comes from
  the server: only reloading would open the old one again, for ever.
- **`whatToKeep.ts`** decides who gets all the pictures of a game before they need them.
- **`install.ts`** holds on to Chrome's offer to install until the player presses "Install the app" (home page, a phone's menu).
  An iPhone makes no offer: there the button opens a sheet that shows how.

The service worker opens every address with the game's page. That is right for `/admin` too, which is a part of it (its own file is
fetched only there, and `/admin/api/` always asks the server). An address the server answers with a page of its own would never
be seen: a new one must be added to `SERVER_ONLY` in `kept.ts`.

The kept page also keeps the security rules it came with (`client/public/_headers`), so they are part of the build's name: a
change of only these is a new version as well.

### Notifications (13.9)

A player whose page is hidden, or whose connection is gone, is called back: the host started the game, it is their turn, someone
offers them a trade, 20 seconds are left on their turn clock. By Web Push, so also with the page closed.

- **Who decides:** `server/src/notices.ts`. It follows the game the server follows anyway for the turn clock, and changes nothing in
  it. It holds, with each seat, whether its page is looked at (`page:looking`, sent when that changes; a lost connection is not
  looking) and the browser's address. In the waiting room the seat of who can be called waits 3 minutes for a lost connection
  instead of 30 s (`CALLED_GRACE_MS`): phones soon cut off a page behind another app. Not the host's, for whom the others wait. Nothing of it is saved: after a restart the page gives its address again when it is back.
- **Sending:** `server/src/push.ts` encrypts the notice for that browser (RFC 8291) and signs the request with the game's key pair
  (VAPID, RFC 8292), with Web Crypto alone. An address is what a browser *says*, so only the push services of Google
  (two hosts: Chrome's, and the one of Brave and Chrome Beta), Apple, Mozilla and Microsoft are ever asked, over https; the log names a
  host that was refused. A failure is logged without the address, and the game never waits for it.
  An address the service says is gone is forgotten, but not in its first minute: Google may not know its own new address yet, so the
  notice is sent again after 2, 4, 8 and 16 s, while it is still news. One that failed otherwise is tried once more. The service can
  read the `Topic` header, so that holds a random mark of the seat and not the room's code. Its test holds the example of the RFC.
- **The page:** `client/src/app/notifications.ts` asks the browser's own question only at the press of our button (the bell in the
  waiting room, the game's menu, or under "While you were away"), and gives the address again at every seat. An iPhone does it
  only for the game on its home screen: there the button shows how to put it there (13.8). `Notify.tsx` is what players see.
  Brave has push turned off as it comes, and refuses at once with the same error as any other failure: there the page names Brave's
  own setting (tried in Brave 156: refused as it comes, an address in 5 s with the setting on).
- **The phone:** the service worker shows the notice and answers the tap (`client/src/app/notices.ts`): the room's page comes to the
  front, or opens anew and offers the seat ("Go back to your game"). Which page has the room, the pages tell it at every seat (`Rooms`):
  the address it sees is the one a page was loaded with, "/" for who joined from the home page. A notice that comes while the player
  looks is shown too, silent and gone at once: Safari takes the address away after three that show nothing. One notice of a room takes the place of the one before, an
  offer stands beside it, and all go when the player is back.

| Who sends | Message | What |
| --- | --- | --- |
| Browser | `push:key` | reply: the public key, or null: this server can't send |
| Browser | `push:on` | this browser's address (`PushAddress`), for the seat |
| Browser | `push:off` | forget it |
| Browser | `page:looking` | whether the page is shown; no reply |

It works only in the built website on a server with the two keys (README.md): not in `npm run dev`, and not in our Android and
iPhone apps, whose window has no Web Push. `npm run check:notify` checks it with keys of its own and real notifications.
**Not known:** how Cloudflare's free plan counts these requests (50 to other sites for each call of the Worker) for a server object
that lives as long as its connections. If the log shows them refused, that is why; only notifications stop.

### Coming back after switching apps (13.4)

A phone that goes to another app may keep its connection, lose it silently, or have the page taken from
memory. When the page is shown again (`visibilitychange`, `pageshow`, `online`: `client/src/socket.ts`),
`Connection.wake()` tries at once if there is no connection, and otherwise asks the server a question and
gives the connection up, to make a new one, if there is no answer in 3 seconds (before, a dead connection
was noticed after up to 45). Only the answer to that question counts: a dead connection may still hand over
what came before the phone slept. Moves that arrive while the page is hidden, or before that answer, are taken
in at once (`usePlayback.catchUp`: no animation, no sound); moves missed while off the server are found by
comparing the rejoined game with the one the tab had kept (`missedMoves`, `onlineSession.ts`). Once the server
has answered, or the page is back in its seat, `missedLines` (`game/awaySummary.ts`) words them for the "While
you were away" sheet (`panels/AwaySheet.tsx`); whose turn it is, the time left, offers and debts on it are read
from the game as it goes on. A page loaded again counts the time from when its seat was last kept (`keptAt`,
`seatKeeper.ts`). Nothing is said of a game that is over: the results say it. A **watcher** has no seat: the
page asks to watch again when the connection is back. The server's leave rules are unchanged. A local game is also saved when the page is hidden, if this tab has
unsaved changes (never a game it only loaded: another tab may have played on).

### Live chat

The voices of the live chat (SPEC.md Part 2, C3) go from browser to browser and
are no part of the game: no move, event or saved room knows of them. The page's
one `LiveCall` (`client/src/game/liveCall.ts`) outlives the chat panel, so a phone
can close the chat and talk on. Every join gets a new `session` number; of two
browsers the one with the higher number calls and the other answers, so they never
call each other at once. A connection to the server that is lost ends the
browser's calls too, and `seated` joins again: one way back for every kind of loss.

### Blocking and reporting

Neither is part of the game: no move, event or saved room knows of them (SPEC.md
Part 2, C4). `useOnlineGame` leaves a blocked player's messages out of the chat it
gives the screens, so lists, counts and dots need to know nothing of it, and tells
`LiveCall.setBlocked`, which stops playing that voice but keeps the connection. A
report (`chat:report`) is answered only after `server/src/reports.ts` has passed it
on; only `worker.ts` knows the address it goes to. The same report again isn't sent
(`SentReports`).

## Tests

- One test file per rule, next to it (`shared/src/rules/*.test.ts`).
- `shared/src/testUtils.ts`: `newGame` (fixed seed), `withRolls(state, [3,4], …)`
  (the next dice will be exactly these; at most about 3 at once), `play(state,
  "roll", { type: "build", tileIndex: 1 }, …)` (fails the test on any
  rejection), `atStage`, `ownEverything`, `giveSet`, `turnActions` (available
  actions without tile actions), `deepFreeze`.
- `client/src/**/*.test.ts(x)`: the replay helpers, log sentences, button
  states and results page helpers. `server/src/*.test.ts`: the room store and
  the message types (`npm test` runs all three packages).
- **The game checker**, `shared/src/testing/gameCheck.ts`: plays whole random
  games (`standardPlans`: 2–6 players, house rules, games that start with
  colour sets, since random play rarely completes one) and checks every
  action: money against payment events, the state's rules (`checkState`:
  positions, jail, decks, pot, buildings even and on whole unmortgaged sets),
  each event against what changed (`checkEvents`: owners, building counts,
  mortgages, rent equal to `rentQuote`, repairs cards; sale, mortgage and
  payoff amounts worked out from "Rule decisions", not by the engine's own
  functions), that nobody is below $0, that debts change only as the events say,
  that a player's own spending never leaves them owing, and that the current
  player, and only they, can act. `FEATURES` lists everything the games must
  show; it is keyed by the event and payment types, so a new one doesn't
  compile until listed. `NOT_YET_POSSIBLE` holds features a later step makes
  reachable.
- `npm run check:games` (`scripts/check-games.ts`) runs the checker, also
  replays every action through the screen's `applyEventToView` and checks a
  game replays exactly from its seed, and prints a report. The pre-commit
  hook (`.githooks/pre-commit`) and CI run it.
- `npm run check:full` plays 100 **full games** (`fullGamePlans`) from an
  ordinary start to a winner, with the same checks on every action. Their
  players play to win (`randomAction` with `toWin`), so someone leaves only by
  running out of money; a game with no winner is a problem. It takes minutes, so
  the hook and CI don't run it.
- `shared/src/simulation.test.ts` runs the standard games and three full games
  inside `npm test`, plus tests of the checker itself.
- `npm run check:bots` (`scripts/check-bots.ts`, with `playBotGame` in
  `shared/src/testing/botGames.ts`) plays bot games: four bots, and one bot
  against three of the checker's players. It checks every bot move against the
  brain's promises and fails on a game without a winner, a stuck bot, a refused
  move, a decision over 20 ms or a style far from its share of wins
  (docs/BOTS.md, section 10). `check:pr` and CI run it.
- `npm run check:browser` plays a real game on the real page (`--theme city` in the
  Model city theme); `check:pr` and CI run it in both themes.
- Every rule has been checked by breaking it on purpose and seeing tests fail.

## Known gaps (planned)

- Any player may send `closeAuction`. Who runs the countdown online is an open question (SPEC.md Part 2, G).
- Online, a player who disconnects loses their seat and the game waits for them (rejoining is 6.5, the turn timer 6.6).

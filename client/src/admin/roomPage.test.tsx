/** One game, opened: what the page says, from the answers of the real server. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameState } from "@game/shared";
import { oneRoomAnswer } from "../../../server/src/admin.js";
import { Countries } from "../../../server/src/countries.js";
import { RoomStore } from "../../../server/src/rooms.js";
import { RoomPage, nowOf, waitsFor } from "./RoomPage.js";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** A property to buy for $60, and one of its set. */
const [TILE, OTHER] = [1, 3];

beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 27, 12) }));
afterEach(() => void vi.useRealTimers());

function game() {
  const store = new RoomStore();
  const ana = store.create("Ana", 4, "private");
  const { code } = ana.room;
  const ben = store.join(code, "Ben");
  store.start(code, ana.seat.id);
  const state: GameState = store.followed(code)!.state;
  const answer = () => oneRoomAnswer(store, new Countries(), code);
  const html = () => renderToStaticMarkup(<RoomPage code={code} answer={answer()} />);
  const facts = () => {
    const { now, room, game } = answer();
    return Object.fromEntries(nowOf({ now, room: room!, game: game! }).map(({ what, is }) => [what, is]));
  };
  return { store, code, state, html, facts, waits: () => waitsFor(answer().game!), ana: ana.seat.id, ben: ben.seat.id };
}

describe("one game, opened", () => {
  it("shows the board: owners, houses, a hotel, mortgages and pieces", () => {
    const { state, html, ana, ben } = game();
    state.properties[TILE] = { owner: ana, buildings: 5, mortgaged: false };
    state.properties[OTHER] = { owner: ana, buildings: 1, mortgaged: false };
    state.properties[5] = { owner: ben, buildings: 0, mortgaged: true };
    state.players[1]!.position = OTHER;
    const tips = [...html().matchAll(/data-tip="([^"]+)"/g)].map(([, tip]) => tip!.split("\n"));
    expect(tips).toHaveLength(40);
    expect(tips[0]!.slice(1)).toEqual(["Ana is here"]);
    expect(tips[TILE]!.slice(1)).toEqual(["Ana owns it, a hotel"]);
    expect(tips[OTHER]!.slice(1)).toEqual(["Ana owns it, 1 house", "Ben is here"]);
    expect(tips[5]!.slice(1)).toEqual(["Ben owns it, mortgaged"]);
    expect(tips[6]!.slice(1)).toEqual(["Nobody owns it"]);
    expect([...html().matchAll(/<u>(\w)<\/u>/g)].map(([, mark]) => mark)).toEqual(["H", "1", "M"]);
    // The strip is in the owner's colour, and the same facts are in the table.
    expect(html().split(`<s style="background:${state.players[0]!.color}">`)).toHaveLength(3);
    expect(text(html())).toContain(`${tips[TILE]![0]} Ana a hotel ${tips[OTHER]![0]} Ana 1 house ${tips[5]![0]} Ben mortgaged Pieces: Ana on ${tips[0]![0]}, Ben on ${tips[OTHER]![0]}.`);
  });

  it("puts both names on a tile two stand on, and no piece for a player who is out", () => {
    const { store, code, html, ben } = game();
    expect(html()).toContain("Ana and Ben are here");
    store.serverMove(code, { type: "removePlayer", playerId: ben, reason: "left" });
    expect(html()).toContain("Ana is here");
    expect(text(html())).toContain("Ana won");
  });

  it("says what the game waits for, at every stage", () => {
    const { state, waits, ana, ben } = game();
    const at = (stage: GameState["turn"]["stage"]) => ((state.turn.stage = stage), waits());
    expect(at({ type: "awaitingRoll" })).toBe("Ana to roll the dice");
    state.players[0]!.inJail = true;
    expect(waits()).toBe("Ana to roll for doubles, pay the fine or use a card");
    expect(at({ type: "awaitingBuyDecision", tileIndex: TILE })).toMatch(/^Ana to buy .+ for \$60, or not$/);
    expect(at({ type: "awaitingTaxChoice", tileIndex: 4 })).toMatch(/^Ana to choose how to pay /);
    expect(at({ type: "auction", tileIndex: TILE, highBid: 0, highBidderId: null })).toMatch(/^Bids for .+, until the time is up$/);
    expect(at({ type: "awaitingEndTurn" })).toBe("Ana to end the turn");
    state.debts = [{ from: ana, to: ben, amount: 30, reason: "rent" }];
    expect(waits()).toBe("Ana to find $30 to Ben");
    state.status = "finished";
    expect(waits()).toBe("Nothing: the game is over");
  });

  it("shows the auction that is on, and since when it is quiet", () => {
    const { store, code, state, facts, html, ana, ben } = game();
    state.turn.stage = { type: "awaitingBuyDecision", tileIndex: TILE };
    store.move(code, ana, { type: "decline" });
    expect(facts()).toMatchObject({ "Turn of": "Ana", "Last move": "0 s ago", "For sale": expect.stringMatching(/, normal price \$60$/), "Highest bid": "None yet" });
    store.move(code, ben, { type: "bid", amount: 20 });
    vi.advanceTimersByTime(12_000);
    expect(facts()).toMatchObject({ "Last move": "12 s ago", "Highest bid": "$20 by Ben" });
    expect(html()).not.toContain("admin__problem");
    vi.advanceTimersByTime(3 * 60_000);
    expect(facts()["Last move"]).toBe("3 min ago: the game has stopped");
    expect(html()).toContain('<dd class="admin__problem">3 min ago: the game has stopped');
  });

  it("shows the trades that wait, a vote, the pot where there is one, and who is away", () => {
    const { store, code, state, facts, ana, ben } = game();
    store.move(code, ana, { type: "offerTrade", to: ben, give: { cash: 25, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } });
    expect(facts()).toMatchObject({ "Trade waiting": "Ana offers Ben $25 for nothing" });
    expect(facts()).not.toHaveProperty("Holiday pot");
    store.serverMove(code, { type: "openKick", playerId: ana });
    store.disconnect(code, ana);
    Object.assign(state, { settings: { ...state.settings, holidayPot: true } });
    expect(facts()).toMatchObject({ "Vote to kick": "Ana, agreed by 0", "Turn of": "Ana, who is away" });
  });

  it("calls neither a finished game stopped, nor a bot away", () => {
    const store = new RoomStore();
    const { room, seat } = store.create("Ana", 3, "public");
    const { code } = room;
    const ben = store.join(code, "Ben").seat.id;
    store.addBot(code, seat.id);
    store.start(code, seat.id);
    const { state } = store.followed(code)!;
    state.currentPlayerIndex = 2;
    const facts = () => {
      const { now, room, game } = oneRoomAnswer(store, new Countries(), code);
      return nowOf({ now, room: room!, game: game! });
    };
    expect(facts()[0]).toEqual({ what: "Turn of", is: state.players[2]!.name });
    for (const playerId of [seat.id, ben]) store.serverMove(code, { type: "removePlayer", playerId, reason: "left" });
    vi.advanceTimersByTime(5 * 60_000);
    expect(facts()).toMatchObject([{ what: "Won by" }, {}, { what: "Last move", is: "5 min ago", bad: false }]);
  });

  it("tells what happened in the words of the game's log, the newest first", () => {
    const { store, code, html, ana, ben } = game();
    store.move(code, ana, { type: "offerTrade", to: ben, give: { cash: 25, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } });
    vi.advanceTimersByTime(5000);
    store.move(code, ben, { type: "declineTrade", offerId: 1 });
    expect(text(html())).toContain("Ben turned down Ana&#x27;s offer Round 1, 0 s ago Ana offers Ben a trade: $25 for nothing Round 1, 5 s ago");
  });

  it("says that nothing happened yet, that a room waits, and that it has closed", () => {
    const { store, code, html, ana, ben } = game();
    expect(text(html())).toContain("What happened The last things, the newest first Nothing yet.");
    store.leave(code, ana);
    store.leave(code, ben);
    expect(text(html())).toBe(`Room ${code} isn’t open (any more). A room closes when its last player has left.`);
    const waiting = store.create("Wim", 2, "public").room.code;
    expect(text(renderToStaticMarkup(<RoomPage code={waiting} answer={oneRoomAnswer(store, new Countries(), waiting)} />))).toContain("The game hasn’t started yet.");
  });
});

import { describe, expect, it } from "vitest";
import { applyAction, createGame, tileNamed, type GameState, type TradeOffer } from "@game/shared";
import { actsFor, answerProblem, counterDraft, newsAfter, nextPopup, offerTiles, sameTrade, tradeNews } from "./offerInfo.js";
import { offerAction, offerProblem, toggleTile, withCash } from "./tradeInfo.js";

const players = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Bob", color: "#00f" },
  { id: "c", name: "Cy", color: "#0f0" },
];

const mud = tileNamed("Mudbrook");
const clayton = tileNamed("Clayton Row");
const north = tileNamed("North Station");

const side = (cash = 0, tiles: number[] = [], jailCards = 0) => ({ cash, tiles, jailCards });

/** Ann owns Mudbrook, Bob North Station and Clayton Row; Ann's offer of Mudbrook and $30 for North Station waits. */
function game(): { state: GameState; offer: TradeOffer } {
  const state = createGame({ players, seed: "offer-info" });
  state.properties[mud] = { owner: "a", buildings: 0, mortgaged: false };
  state.properties[north] = { owner: "b", buildings: 0, mortgaged: false };
  state.properties[clayton] = { owner: "b", buildings: 0, mortgaged: false };
  const offer = { id: 1, from: "a", to: "b", give: side(30, [mud]), get: side(0, [north]) };
  state.offers = [offer];
  state.nextOfferId = 2;
  return { state, offer };
}

describe("which offer pops up", () => {
  const offers = [1, 4, 6].map((id) => ({ ...game().offer, id }));

  it("is the oldest one not opened yet", () => {
    expect(nextPopup(offers, 0)?.id).toBe(1);
    expect(nextPopup(offers, 1)?.id).toBe(4);
    expect(nextPopup(offers, 5)?.id).toBe(6);
  });

  it("is none once the newest has been opened, so each pops up once", () => {
    expect(nextPopup(offers, 6)).toBeUndefined();
    expect(nextPopup([], 0)).toBeUndefined();
  });
});

describe("what an offer hands over", () => {
  it("lists only the tiles in that side, with their colour and mortgage as they are now", () => {
    const { state, offer } = game();
    state.properties[north]!.mortgaged = true;

    expect(offerTiles(state, "a", offer.give)).toEqual([{ tileIndex: mud, name: "Mudbrook", color: expect.any(String), mortgaged: false }]);
    expect(offerTiles(state, "b", offer.get)).toEqual([{ tileIndex: north, name: "North Station", color: null, mortgaged: true }]);
    expect(offerTiles(state, "a", side(10))).toEqual([]);
  });
});

describe("the answers", () => {
  it("act for the player asked, except cancel, which is the sender's", () => {
    const { offer } = game();

    expect((["acceptTrade", "declineTrade", "counterTrade"] as const).map((type) => actsFor(offer, type))).toEqual(["b", "b", "b"]);
    expect(actsFor(offer, "cancelTrade")).toBe("a");
  });

  it("all work for a waiting offer", () => {
    const { state, offer } = game();

    for (const type of ["acceptTrade", "declineTrade", "counterTrade", "cancelTrade"] as const) {
      expect(answerProblem(state, offer, type)).toBeNull();
    }
  });

  it("give the engine's reason: nothing is accepted during an auction", () => {
    const { state, offer } = game();
    state.turn.stage = { type: "auction", tileIndex: tileNamed("East Station"), highBid: 0, highBidderId: null };

    expect(answerProblem(state, offer, "acceptTrade")).toBe(
      "You can't accept the trade now: the game is waiting for the auction to finish",
    );
    expect(answerProblem(state, offer, "declineTrade")).toBeNull();
  });
});

describe("changing an offer", () => {
  it("starts from the same trade seen from the other side, without sharing its lists", () => {
    const { offer } = game();
    const draft = counterDraft(offer);

    expect(draft).toEqual({ to: "a", give: side(0, [north]), get: side(30, [mud]) });
    expect(draft.give.tiles).not.toBe(offer.get.tiles);
  });

  it("knows when nothing has been changed, whatever order the tiles are in", () => {
    const draft = { to: "a", give: side(0, [north, clayton]), get: side(30, [mud]) };

    expect(sameTrade(draft, { ...draft, give: side(0, [clayton, north]) })).toBe(true);
    for (const changed of [
      { ...draft, to: "c" },
      { ...draft, give: side(0, [north]) },
      { ...draft, give: side(0, [north, mud]) },
      { ...draft, get: side(40, [mud]) },
      { ...draft, get: side(30, [mud], 1) },
      { ...draft, give: draft.get, get: draft.give },
    ]) {
      expect(sameTrade(draft, changed)).toBe(false);
    }
  });

  it("is sent as a counter to that offer, which the engine takes", () => {
    const { state, offer } = game();
    const start = counterDraft(offer);
    const draft = { ...start, give: toggleTile(start.give, clayton), get: withCash(start.get, 100) };

    expect(offerProblem(state, "b", draft, offer.id)).toBeNull();
    const result = applyAction(state, "b", offerAction(draft, offer.id));
    expect(result.ok && result.state.offers).toEqual([
      { id: 2, from: "b", to: "a", give: side(0, [clayton, north].sort((x, y) => x - y)), get: side(100, [mud]) },
    ]);
  });

  it("shows the engine's reason about the counter, not about a new offer", () => {
    const { state, offer } = game();
    // Bob answers on Ann's turn: a new offer from him would be refused as not his turn.
    expect(offerProblem(state, "b", counterDraft(offer), offer.id)).toBeNull();
    expect(offerProblem(state, "b", counterDraft(offer))).toBe("It's Ann's turn");
    expect(offerProblem(state, "b", { ...counterDraft(offer), get: side(9999) }, offer.id)).toBe("Ann has $1500 and can't give $9999");
  });
});

describe("news of how offers ended", () => {
  it("is replaced by newer news, kept through other actions, and dropped by a new offer or the next turn", () => {
    const { state } = game();
    const who = { from: "a", to: "b" };
    const old = ["old news"];

    expect(newsAfter(old, [{ type: "tradeDeclined", offerId: 1, ...who }], state)).toEqual(["Bob turned down Ann's offer"]);
    expect(newsAfter(old, [{ type: "declined", playerId: "a", tileIndex: north }], state)).toEqual(old);
    expect(newsAfter(old, [{ type: "tradeCancelled", offerId: 1, ...who }], state)).toEqual(old);
    expect(newsAfter(old, [{ type: "turnStarted", playerId: "b", turnNumber: 2 }], state)).toEqual([]);
    expect(newsAfter(old, [{ type: "tradeOffered", offerId: 2, ...who, give: side(1), get: side() }], state)).toEqual([]);
    expect(newsAfter(old, [{ type: "tradeCountered", offerId: 3, replaces: 2, ...who, give: side(1), get: side() }], state)).toEqual([]);
  });

  it("tells accepting, declining and automatic cancelling, not sending or withdrawing", () => {
    const { state, offer } = game();
    const who = { from: "a", to: "b" };

    expect(
      tradeNews(
        [
          { type: "tradeOffered", offerId: 2, ...who, give: side(1), get: side() },
          { type: "tradeAccepted", offerId: 1, ...who, give: offer.give, get: offer.get },
          { type: "tradeCancelled", offerId: 2, ...who, reason: "Ann doesn't own Mudbrook" },
          { type: "tradeDeclined", offerId: 3, ...who },
          { type: "tradeCancelled", offerId: 4, ...who },
          { type: "payment", from: "a", to: "b", amount: 30, reason: "trade" },
        ],
        state,
      ),
    ).toEqual([
      "Bob accepted: Ann gave Mudbrook and $30 and got North Station",
      "Ann's offer to Bob was cancelled: Ann doesn't own Mudbrook",
      "Bob turned down Ann's offer",
    ]);
  });
});

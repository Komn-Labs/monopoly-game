import { describe, expect, it } from "vitest";
import { applyAction, createGame, tileNamed, type GameState } from "@game/shared";
import {
  canOfferTrade,
  draftOutcome,
  draftSummary,
  isEmptyDraft,
  newDraft,
  offerAction,
  offerProblem,
  offerText,
  parseCash,
  toggleTile,
  tradePartnerList,
  tradeTileGroups,
  withCash,
  withJailCards,
  withPartner,
  wouldComplete,
} from "./tradeInfo.js";

const players = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Bob", color: "#00f" },
  { id: "c", name: "Cy", color: "#0f0" },
];

const mud = tileNamed("Mudbrook");
const clayton = tileNamed("Clayton Row");
const north = tileNamed("North Station");

/** Ann owns Mudbrook and Clayton Row (the brown set), Bob owns North Station. */
function game(): GameState {
  const state = createGame({ players, seed: "trade-info" });
  state.properties[mud] = { owner: "a", buildings: 0, mortgaged: false };
  state.properties[clayton] = { owner: "a", buildings: 0, mortgaged: false };
  state.properties[north] = { owner: "b", buildings: 0, mortgaged: false };
  return state;
}

describe("building a draft", () => {
  it("starts empty, for the player picked", () => {
    expect(newDraft("b")).toEqual({ to: "b", give: { cash: 0, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } });
    expect(isEmptyDraft(newDraft("b"))).toBe(true);
  });

  it("isn't empty once anything is asked for or given: cash, a tile or a jail card, on either side", () => {
    const base = newDraft("b");
    expect(isEmptyDraft({ ...base, give: withCash(base.give, 1) })).toBe(false);
    expect(isEmptyDraft({ ...base, get: toggleTile(base.get, north) })).toBe(false);
    expect(isEmptyDraft({ ...base, give: withJailCards(base.give, 1, 1) })).toBe(false);
    expect(isEmptyDraft({ ...base, get: withJailCards(base.get, 1, 2) })).toBe(false);
  });

  it("ticks and unticks tiles, keeping them in board order", () => {
    let side = newDraft("b").give;
    side = toggleTile(side, clayton);
    side = toggleTile(side, mud);
    expect(side.tiles).toEqual([mud, clayton]);
    expect(toggleTile(side, mud).tiles).toEqual([clayton]);
  });

  it("doesn't change the side it is given", () => {
    const side = newDraft("b").give;
    toggleTile(side, mud);
    withCash(side, 20);
    withJailCards(side, 1, 2);
    expect(side).toEqual({ cash: 0, tiles: [], jailCards: 0 });
  });

  it("reads typed cash as whole dollars, never below 0", () => {
    expect(parseCash("30")).toBe(30);
    expect(parseCash("12.9")).toBe(12);
    expect(parseCash("")).toBe(0);
    expect(parseCash("-5")).toBe(0);
    expect(parseCash("abc")).toBe(0);
  });

  it("keeps cash and jail cards from going below 0, and jail cards within what is held", () => {
    const side = newDraft("b").give;
    expect(withCash(side, -4).cash).toBe(0);
    expect(withCash(side, 7.8).cash).toBe(7);
    expect(withJailCards(side, 3, 2).jailCards).toBe(2);
    expect(withJailCards(side, -1, 2).jailCards).toBe(0);
    expect(withJailCards(side, 1, 0).jailCards).toBe(0);
  });

  it("clears what is asked for when another partner is picked, and keeps what is given", () => {
    let draft = newDraft("b");
    draft = { ...draft, give: withCash(draft.give, 20), get: toggleTile(draft.get, north) };
    expect(withPartner(draft, "b")).toBe(draft);
    const other = withPartner(draft, "c");
    expect(other.to).toBe("c");
    expect(other.give.cash).toBe(20);
    expect(other.get).toEqual({ cash: 0, tiles: [], jailCards: 0 });
  });

  it("sends the draft as an offerTrade action", () => {
    const draft = { ...newDraft("b"), give: withCash(newDraft("b").give, 10) };
    expect(offerAction(draft)).toEqual({ type: "offerTrade", to: "b", give: draft.give, get: draft.get });
  });
});

describe("what the engine says", () => {
  it("lists the other players in turn order after the current one, leaving out the bankrupt", () => {
    const state = game();
    expect(tradePartnerList(state, "a").map((p) => p.id)).toEqual(["b", "c"]);
    expect(tradePartnerList(state, "b").map((p) => p.id)).toEqual(["c", "a"]);
    state.players[1]!.bankrupt = true;
    expect(tradePartnerList(state, "a").map((p) => p.id)).toEqual(["c"]);
  });

  it("allows the Trade button before rolling, also with an offer waiting, and not in the middle of a buy decision", () => {
    const state = game();
    expect(canOfferTrade(state, "a")).toBe(true);
    expect(canOfferTrade(state, "b")).toBe(false);
    const buying = { ...state, turn: { ...state.turn, stage: { type: "awaitingBuyDecision" as const, tileIndex: tileNamed("East Station") } } };
    expect(canOfferTrade(buying, "a")).toBe(false);
    const offered = applyAction(state, "a", { type: "offerTrade", to: "b", give: { cash: 5, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } });
    expect(offered.ok && canOfferTrade(offered.state, "a")).toBe(true);
  });

  it("gives the engine's reason for an empty offer, too much cash and a tile that isn't theirs", () => {
    const state = game();
    expect(offerProblem(state, "a", newDraft("b"))).toBe("Offer or ask for something");
    const rich = { ...newDraft("b"), give: withCash(newDraft("b").give, 5000) };
    expect(offerProblem(state, "a", rich)).toBe("Ann has $1,500 and can't give $5,000");
    const wrong = { ...newDraft("b"), get: toggleTile(newDraft("b").get, mud) };
    expect(offerProblem(state, "a", wrong)).toBe("Bob doesn't own Mudbrook");
  });

  it("has no reason for a valid offer", () => {
    const state = game();
    const draft = { to: "b", give: toggleTile(newDraft("b").give, mud), get: toggleTile(newDraft("b").get, north) };
    expect(offerProblem(state, "a", draft)).toBeNull();
    expect(isEmptyDraft(draft)).toBe(false);
  });

  it("gives the stage's own reason while the stage doesn't allow an offer", () => {
    const state = game();
    const buying = { ...state, turn: { ...state.turn, stage: { type: "awaitingBuyDecision" as const, tileIndex: tileNamed("East Station") } } };
    const draft = { ...newDraft("b"), give: withCash(newDraft("b").give, 5) };
    expect(offerProblem(buying, "a", draft)).toBe("You can't offer a trade now: the game is waiting for a decision to buy or decline");
  });
});

describe("tiles each side can offer", () => {
  it("groups the owner's tiles and allows them when no set has buildings", () => {
    const groups = tradeTileGroups(game(), "a", "a", "b");
    expect(groups).toHaveLength(1);
    expect(groups[0]!.title).toBe("Brown set");
    expect(groups[0]!.rows.map((r) => [r.name, r.locked])).toEqual([
      ["Mudbrook", null],
      ["Clayton Row", null],
    ]);
  });

  it("locks every tile of a set with a building, with the engine's reason, on either side", () => {
    const state = game();
    state.properties[mud]!.buildings = 1;
    const mine = tradeTileGroups(state, "a", "a", "b")[0]!.rows;
    expect(mine.map((r) => r.locked)).toEqual([
      "Mudbrook can't be traded: sell the buildings on the brown set first",
      "Clayton Row can't be traded: sell the buildings on the brown set first",
    ]);
    // Seen from Bob's side (Ann is making the offer), Ann's tiles are locked the same way.
    expect(tradeTileGroups(state, "a", "b", "a")[0]!.rows.every((r) => r.locked !== null)).toBe(true);
    // Bob's station is not in that set.
    expect(tradeTileGroups(state, "b", "a", "b")[0]!.rows[0]!.locked).toBeNull();
  });

  it("marks mortgaged tiles and still allows them", () => {
    const state = game();
    state.properties[north]!.mortgaged = true;
    const row = tradeTileGroups(state, "b", "a", "b")[0]!.rows[0]!;
    expect(row).toMatchObject({ name: "North Station", mortgaged: true, locked: null });
  });
});

describe("the words", () => {
  it("summarises a draft", () => {
    const state = game();
    const draft = {
      to: "b",
      give: { cash: 30, tiles: [mud], jailCards: 0 },
      get: { cash: 0, tiles: [north], jailCards: 1 },
    };
    expect(draftSummary(state, "a", draft)).toBe("Ann gives Mudbrook and $30 and gets North Station and a jail card");
    expect(draftSummary(state, "a", newDraft("b"))).toBe("Ann gives nothing and gets nothing");
  });

  it("tells a waiting offer", () => {
    const offer = { id: 1, from: "a", to: "b", give: { cash: 10, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [north], jailCards: 0 } };
    expect(offerText(game(), offer)).toBe("Ann offered Bob a trade: $10 for North Station");
  });
});

describe("what a trade would lead to", () => {
  const side = (cash: number, ...tiles: number[]) => ({ cash, tiles, jailCards: 0 });

  it("is each player's cash after it, and the sets it completes", () => {
    const state = game();
    state.properties[clayton]!.owner = "b";
    const before = structuredClone(state);
    const draft = { to: "b", give: side(120), get: side(0, clayton) };
    expect(draftOutcome(state, "a", draft)).toEqual({ cash: { a: 1380, b: 1620 }, sets: { a: ["brown"], b: [] } });
    // The other way round, the set is the other player's.
    expect(draftOutcome(state, "a", { to: "b", give: side(0, mud), get: side(30) })).toEqual({ cash: { a: 1530, b: 1470 }, sets: { a: [], b: ["brown"] } });
    expect(state).toEqual(before);
  });

  it("says nothing about a set they already have", () => {
    expect(draftOutcome(game(), "a", { to: "b", give: side(10), get: side(0, north) })!.sets).toEqual({ a: [], b: [] });
  });

  it("is unknown while the offer can't be made", () => {
    expect(draftOutcome(game(), "a", newDraft("b"))).toBeNull();
    expect(draftOutcome(game(), "a", { to: "b", give: side(5000), get: side(0) })).toBeNull();
  });

  it("works for an offer that is being changed", () => {
    const sent = applyAction(game(), "a", { type: "offerTrade", to: "b", give: side(10), get: side(0, north) });
    if (!sent.ok) throw new Error(sent.reason);
    const id = sent.state.offers[0]!.id;
    expect(draftOutcome(sent.state, "b", { to: "a", give: side(0, north), get: side(50) }, id)!.cash).toEqual({ a: 1450, b: 1550 });
  });

  it("marks a tile that completes a set for the player who gets it", () => {
    const state = game();
    state.properties[clayton]!.owner = "b";
    expect([wouldComplete(state, "a", clayton), wouldComplete(state, "b", mud)]).toEqual([true, true]);
    expect([wouldComplete(state, "c", mud), wouldComplete(state, "a", mud), wouldComplete(state, "a", north)]).toEqual([false, false, false]);
    // Ann has the whole brown set here: it isn't news.
    expect(wouldComplete(game(), "a", mud)).toBe(false);
  });
});

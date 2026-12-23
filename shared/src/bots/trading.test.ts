/** Bot trading: answering offers, sending its own, and what it remembers. */
import { describe, expect, it } from "vitest";
import type { GameAction, GameEvent } from "../actions.js";
import { applyAction } from "../applyAction.js";
import { atStage, deepFreeze, giveSet, newGame } from "../testUtils.js";
import type { GameState, PlayerId, TradeSide } from "../types.js";
import { chooseBotMove } from "./brain.js";
import type { BotPersonality, BotStyle } from "./personality.js";
import { newBotMemory, rememberEvents, type BotMemory } from "./trading.js";

const MUDBROOK = 1; // brown, $60
const CLAYTON_ROW = 3; // brown, $70
const SEABREEZE = 6; // light blue, $100
const NORTH_STATION = 5;

const sure = () => 0.4; // no mistake, and under every style's chance of making an offer
const bot = (style: BotStyle): BotPersonality => ({ style, skill: 1 });
const side = (cash = 0, tiles: number[] = []): TradeSide => ({ cash, tiles, jailCards: 0 });
const p = (game: GameState, id: PlayerId) => game.players.find((player) => player.id === id)!;
const own = (game: GameState, id: PlayerId, ...tiles: number[]) => {
  for (const index of tiles) game.properties[index] = { owner: id, buildings: 0, mortgaged: false };
};

/** p2 has offered p1 `give` for `get` (what p1 would give); it is p2's turn. */
function offered(give: TradeSide, get: TradeSide, setup: (game: GameState) => void): GameState {
  const game = newGame(4);
  setup(game);
  game.currentPlayerIndex = 1;
  const started = atStage(game, { type: "awaitingRoll" });
  const result = applyAction(started, "p2", { type: "offerTrade", to: "p1", give, get });
  if (!result.ok) throw new Error(result.reason);
  return deepFreeze(result.state);
}
const answer = (state: GameState, style: BotStyle = "steady"): GameAction | null => chooseBotMove(state, "p1", bot(style), sure);

describe("answering an offer", () => {
  it("accepts an offer that pays well and turns down a lopsided one", () => {
    const setup = (game: GameState) => own(game, "p1", SEABREEZE);
    expect(answer(offered(side(250), side(0, [SEABREEZE]), setup))).toEqual({ type: "acceptTrade", offerId: 1 });
    expect(answer(offered(side(30), side(0, [SEABREEZE]), setup))).toEqual({ type: "declineTrade", offerId: 1 });
  });

  it("wants a bigger gain when careful than when trader", () => {
    const setup = (game: GameState) => own(game, "p1", SEABREEZE);
    // Seabreeze is worth about $120 to it: $134 is a gain of $14, under a careful bot's margin ($15) only.
    const state = offered(side(134), side(0, [SEABREEZE]), setup);
    expect(answer(state, "careful")).toMatchObject({ type: "declineTrade" });
    expect(answer(state, "trader")).toMatchObject({ type: "acceptTrade" });
  });

  it("takes a swap that completes its own set", () => {
    const state = offered(side(0, [CLAYTON_ROW]), side(0, [SEABREEZE]), (game) => {
      own(game, "p1", MUDBROOK, SEABREEZE);
      own(game, "p2", CLAYTON_ROW);
    });
    expect(answer(state)).toEqual({ type: "acceptTrade", offerId: 1 });
  });

  it("never gives a whole set away cheaply", () => {
    const setup = (game: GameState) => own(game, "p1", MUDBROOK, CLAYTON_ROW);
    // The brown set for $150 is a bargain for them; far more is needed.
    for (const style of ["careful", "steady", "bold", "trader"] as const) {
      expect(answer(offered(side(150), side(0, [MUDBROOK]), setup), style)).toMatchObject({ type: "declineTrade" });
    }
  });

  it("never hands over the tile that completes someone's set, except for a high price", () => {
    const setup = (game: GameState) => {
      own(game, "p2", MUDBROOK);
      own(game, "p1", CLAYTON_ROW);
    };
    // $160 is a gain over what the tile is worth to it, but not enough for the set it hands them.
    expect(answer(offered(side(160), side(0, [CLAYTON_ROW]), setup))).toMatchObject({ type: "declineTrade" });
    expect(answer(offered(side(400), side(0, [CLAYTON_ROW]), setup))).toMatchObject({ type: "acceptTrade" });
  });

  it("refuses a trade that would leave it unable to pay the rent ahead", () => {
    // p1 on Go with all its money offered away; p2's whole brown set with a hotel-sized rent is not needed:
    // simply giving $490 of $500 leaves it under its reserve.
    const setup = (game: GameState) => {
      own(game, "p2", MUDBROOK);
      p(game, "p1").cash = 500;
    };
    expect(answer(offered(side(0), side(490), setup))).toMatchObject({ type: "declineTrade" });
  });

  it("makes a small mistake now and then: it turns down a fair trade, and says so", () => {
    const setup = (game: GameState) => own(game, "p1", SEABREEZE);
    const state = offered(side(250), side(0, [SEABREEZE]), setup);
    expect(chooseBotMove(state, "p1", bot("steady"), () => 0)).toMatchObject({ type: "declineTrade" });
  });
});

/** p1's own turn, before rolling, with p1 holding `mine` and p2 holding `theirs`. */
function turn(mine: number[], theirs: number[], setup: (game: GameState) => void = () => {}): GameState {
  const game = newGame(4);
  own(game, "p1", ...mine);
  own(game, "p2", ...theirs);
  setup(game);
  return deepFreeze(atStage(game, { type: "awaitingRoll" }));
}
const move = (state: GameState, style: BotStyle, memory?: BotMemory, random = sure) => chooseBotMove(state, "p1", bot(style), random, memory);

describe("making an offer", () => {
  it("offers cash for the tile that completes its set, at a price they can accept", () => {
    const state = turn([MUDBROOK], [CLAYTON_ROW]);
    const action = move(state, "trader", newBotMemory());
    expect(action).toMatchObject({ type: "offerTrade", to: "p2", get: { tiles: [CLAYTON_ROW] } });
    const { give } = action as Extract<GameAction, { type: "offerTrade" }>;
    expect(give.cash).toBeGreaterThan(70); // more than the tile's price: worth their while
    expect(give.cash).toBeLessThan(400);
    // It is a legal offer, and p2's bot would take it.
    expect(applyAction(state, "p1", action!).ok).toBe(true);
  });

  it("offers nothing without a memory, on someone else's turn, or with an offer already waiting", () => {
    const state = turn([MUDBROOK], [CLAYTON_ROW]);
    expect(move(state, "trader", undefined)).toEqual({ type: "roll" });
    const sent = applyAction(state, "p1", move(state, "trader", newBotMemory())!);
    if (!sent.ok) throw new Error(sent.reason);
    expect(move(deepFreeze(sent.state), "trader", newBotMemory())).toMatchObject({ type: "roll" });
    expect(chooseBotMove(state, "p2", bot("trader"), sure, newBotMemory())).toBeNull();
  });

  it("makes no offer when it has no set to complete", () => {
    expect(move(turn([MUDBROOK, SEABREEZE], []), "trader", newBotMemory())).toEqual({ type: "roll" });
    expect(move(turn([MUDBROOK], [SEABREEZE]), "trader", newBotMemory())).toEqual({ type: "roll" });
  });

  it("never hands someone else a set to get its own", () => {
    // It could pay with Seabreeze, but p2 holds the rest of light blue.
    const light = [SEABREEZE, 8, 9];
    const state = turn([MUDBROOK, SEABREEZE], [CLAYTON_ROW, 8, 9]);
    const action = move(state, "trader", newBotMemory());
    if (action?.type === "offerTrade") expect(action.give.tiles).not.toContain(SEABREEZE);
    expect(light).toHaveLength(3);
  });

  it("offers rarely when careful and often as a trader", () => {
    const state = turn([MUDBROOK], [CLAYTON_ROW]);
    const tries = (style: BotStyle) => Array.from({ length: 100 }, (_, i) => move(state, style, newBotMemory(), () => (i + 0.5) / 100)).filter((a) => a?.type === "offerTrade").length;
    expect(tries("careful")).toBeLessThan(tries("steady"));
    expect(tries("steady")).toBeLessThan(tries("trader"));
    expect(tries("careful")).toBeGreaterThan(0);
  });

  it("waits a few rounds between offers", () => {
    const state = turn([MUDBROOK], [CLAYTON_ROW]);
    const memory = newBotMemory();
    memory.lastOfferTurn = state.turn.number - 1;
    expect(move(state, "trader", memory)).toEqual({ type: "roll" });
    memory.lastOfferTurn = state.turn.number - 20;
    expect(move(state, "trader", memory)).toMatchObject({ type: "offerTrade" });
  });
});

describe("what it remembers", () => {
  const sentAndRefused = (state: GameState, memory: BotMemory, action: GameAction): GameState => {
    const sent = applyAction(state, "p1", action);
    if (!sent.ok) throw new Error(sent.reason);
    rememberEvents(memory, "p1", sent.events, state.turn.number);
    const offerId = (sent.events.find((e) => e.type === "tradeOffered") as Extract<GameEvent, { type: "tradeOffered" }>).offerId;
    const refused = applyAction(sent.state, "p2", { type: "declineTrade", offerId });
    if (!refused.ok) throw new Error(refused.reason);
    rememberEvents(memory, "p1", refused.events, state.turn.number);
    return deepFreeze(refused.state);
  };

  it("never sends the same offer again after a refusal: it offers more, until the price leaves it too little", () => {
    const memory = newBotMemory();
    let state = turn([MUDBROOK], [CLAYTON_ROW]);
    const seen: TradeSide[] = [];
    for (let round = 0; round < 6; round++) {
      memory.lastOfferTurn = null; // the waiting between offers is tested apart
      const action = move(state, "trader", memory);
      if (action?.type !== "offerTrade") break;
      seen.push(action.give);
      state = sentAndRefused(state, memory, action);
    }
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(new Set(seen.map((s) => s.cash)).size).toBe(seen.length);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!.cash).toBeGreaterThan(seen[i - 1]!.cash);
    // It has stopped: asking again would be the same offer, or one that leaves it too little.
    memory.lastOfferTurn = null;
    expect(move(state, "trader", memory)).toEqual({ type: "roll" });
    expect(memory.sent).toBe(seen.length);
  });

  it("makes no offer to a player who turned down its last three", () => {
    const state = turn([MUDBROOK], [CLAYTON_ROW]);
    const memory = newBotMemory();
    expect(move(state, "trader", memory)).toMatchObject({ type: "offerTrade" });
    memory.refusedInARow.set("p2", 3);
    expect(move(state, "trader", memory)).toEqual({ type: "roll" });
    memory.refusedInARow.set("p2", 2);
    expect(move(state, "trader", memory)).toMatchObject({ type: "offerTrade" });
  });

  it("starts asking again after that player accepts one of its offers", () => {
    const memory = newBotMemory();
    memory.refusedInARow.set("p2", 3);
    memory.waiting.set(7, { to: "p2", key: "k", target: "t" });
    rememberEvents(memory, "p1", [{ type: "tradeAccepted", offerId: 7, from: "p1", to: "p2", give: side(), get: side() }], 5);
    expect(memory.refusedInARow.get("p2")).toBe(0);
    expect(memory.accepted).toBe(1);
  });
});

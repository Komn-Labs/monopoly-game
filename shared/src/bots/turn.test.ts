/** Which bot moves next in a local game, and what the wait before it is. */
import { describe, expect, it } from "vitest";
import { applyAction } from "../applyAction.js";
import { createGame } from "../createGame.js";
import type { GameState } from "../types.js";
import type { BotPersonality } from "./personality.js";
import { MAX_DELAY_MS } from "./timing.js";
import { newBotMemory, type BotMemory } from "./trading.js";
import { delayKind, nextBotMove } from "./turn.js";

const bot = (style: BotPersonality["style"]): BotPersonality => ({ style, skill: 1 });
const newGame = (bots: string[] = ["p2", "p3"]): GameState =>
  createGame({
    players: ["p1", "p2", "p3"].map((id, i) => ({ id, name: `Player ${i + 1}`, color: `#${i + 1}${i + 1}${i + 1}`, ...(bots.includes(id) ? { bot: true as const } : {}) })),
    seed: "local-bots",
  });
const personalities = { p2: bot("steady"), p3: bot("bold") };
const memories = new Map<string, BotMemory>([["p2", newBotMemory()], ["p3", newBotMemory()]]);
const sure = () => 0.4;
const play = (state: GameState, id: string, action: Parameters<typeof applyAction>[2]) => {
  const result = applyAction(state, id, action);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
};

describe("which bot moves next", () => {
  it("none, on a person's turn", () => {
    expect(nextBotMove(newGame(), personalities, memories, sure)).toBeNull();
  });

  it("the bot whose turn it is, with a pause a person would take", () => {
    const state = newGame();
    state.currentPlayerIndex = 1; // p2's turn, before its roll
    expect(state.turn.stage.type).toBe("awaitingRoll");
    const move = nextBotMove(state, personalities, memories, sure)!;
    expect(move.playerId).toBe("p2");
    expect(move.action).toEqual({ type: "roll" });
    expect(move.delayMs).toBeGreaterThanOrEqual(1000);
    expect(move.delayMs).toBeLessThanOrEqual(MAX_DELAY_MS);
  });

  it("none once the game is over, or for a bot that is out", () => {
    const state = newGame();
    expect(nextBotMove({ ...state, status: "finished" }, personalities, memories, sure)).toBeNull();
    const out = newGame();
    out.currentPlayerIndex = 1;
    out.players[1]!.bankrupt = true;
    expect(nextBotMove(out, personalities, memories, sure)).toBeNull();
  });

  it("answers an offer made to it, on anyone's turn", () => {
    const state = newGame();
    state.properties[6] = { owner: "p2", buildings: 0, mortgaged: false };
    const sent = play(state, "p1", { type: "offerTrade", to: "p2", give: { cash: 900, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [6], jailCards: 0 } });
    const move = nextBotMove(sent, personalities, memories, sure)!;
    expect(move).toMatchObject({ playerId: "p2", action: { type: "acceptTrade" } });
    expect(move.delayMs).toBeGreaterThanOrEqual(5000);
  });

  it("in an auction, a bot bids even on a person's turn", () => {
    // p1 lands on a tile and declines it: the auction opens.
    const state = newGame();
    state.turn.stage = { type: "awaitingBuyDecision", tileIndex: 6 };
    state.players[0]!.position = 6;
    const auction = play(state, "p1", { type: "decline" });
    expect(auction.turn.stage.type).toBe("auction");
    const move = nextBotMove(auction, personalities, memories, sure)!;
    expect(move.action.type).toBe("bid");
    expect(["p2", "p3"]).toContain(move.playerId);
    expect(move.delayMs).toBeLessThanOrEqual(6000);
  });
});

describe("how long a move takes", () => {
  it("is a simple pause for a roll, a choice for a purchase, longer for offers", () => {
    const state = newGame();
    expect(delayKind(state, { type: "roll" }, false)).toBe("first");
    state.turn.number = 5;
    expect(delayKind(state, { type: "roll" }, false)).toBe("simple");
    expect(delayKind(state, { type: "endTurn" }, false)).toBe("simple");
    expect(delayKind(state, { type: "buy" }, false)).toBe("choice");
    expect(delayKind(state, { type: "build", tileIndex: 1 }, false)).toBe("choice");
    expect(delayKind(state, { type: "bid", amount: 10 }, false)).toBe("bid");
    expect(delayKind(state, { type: "offerTrade", to: "p2", give: { cash: 1, tiles: [], jailCards: 0 }, get: { cash: 0, tiles: [], jailCards: 0 } }, false)).toBe("makeOffer");
    expect(delayKind(state, { type: "acceptTrade", offerId: 1 }, true)).toBe("answerOffer");
  });
});

describe("a vote to kick", () => {
  it("a bot agrees once a person has voted, after a short pause", () => {
    const state = newGame(["p3"]);
    state.kick = { playerId: "p1", turn: state.turn.number, votes: [] };
    expect(nextBotMove(state, { p3: bot("bold") }, memories, sure)).toBeNull(); // p2, a person, hasn't voted
    state.kick.votes = ["p2"];
    const move = nextBotMove(state, { p3: bot("bold") }, memories, sure)!;
    expect(move).toMatchObject({ playerId: "p3", action: { type: "voteKick" } });
    expect(move.delayMs).toBeLessThanOrEqual(MAX_DELAY_MS);
    // Once it has voted there is nothing left for the bot to do about it.
    state.kick.votes = ["p2", "p3"];
    expect(nextBotMove(state, { p3: bot("bold") }, memories, sure)).toBeNull();
  });

  it("bots alone never vote out the only person in the game", () => {
    const state = newGame(["p2", "p3"]);
    state.kick = { playerId: "p1", turn: state.turn.number, votes: [] };
    expect(nextBotMove(state, personalities, memories, sure)).toBeNull();
  });
});

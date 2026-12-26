import { describe, expect, it } from "vitest";
import type { GameEvent } from "@game/shared";
import type { TokenName } from "../board/PlayerToken.js";
import { footstepsOf } from "../themes/look.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { callOf, EVENT_GAP, soundOf, SOUNDS, Spacing, type SoundName } from "./sounds.js";
import { NOBODY } from "./viewer.js";

const side = { cash: 0, tiles: [], jailCards: 0 };
const pays = (from: string, to: string, reason: Extract<GameEvent, { type: "payment" }>["reason"]): GameEvent => ({
  type: "payment",
  from,
  to,
  amount: 50,
  reason,
});

describe("the sound of an event", () => {
  const rent = pays("ana", "ben", "rent");
  const start = pays("bank", "ana", "passedStart");
  const turn: GameEvent = { type: "turnStarted", playerId: "ana", turnNumber: 3 };
  const offer: GameEvent = { type: "tradeOffered", offerId: 1, from: "ana", to: "ben", give: side, get: side };
  const accepted: GameEvent = { ...offer, type: "tradeAccepted" };
  const declined: GameEvent = { type: "tradeDeclined", offerId: 1, from: "ana", to: "ben" };
  const owed: GameEvent = { type: "debtOwed", from: "ana", to: "ben", amount: 10, reason: "rent" };
  const vote: GameEvent = { type: "kickOpened", playerId: "ana" };

  // What it is on one screen, and online for Ana, Ben, Cy (in the game) and a watcher.
  it.each<[string, GameEvent, ...(SoundName | null)[]]>([
    ["a turn", turn, "turn", "turn", null, null, null],
    ["rent", rent, "pay", "pay", "gain", null, null],
    ["money from the bank", start, "gain", "gain", null, null, null],
    ["an offer", offer, "offer", null, "offer", null, null],
    ["a trade made", accepted, "deal", "deal", "deal", null, null],
    ["an offer turned down", declined, "noDeal", "noDeal", null, null, null],
    ["a debt", owed, "owe", "owe", null, null, null],
    ["a vote to kick", vote, "turn", "turn", null, null, null],
  ])("%s is heard only by those it is about", (_what, event, ...expected) => {
    expect([null, "ana", "ben", "cy", NOBODY].map((me) => soundOf(event, me))).toEqual(expected);
  });

  it("on the board is the same for everyone", () => {
    const events: [GameEvent, SoundName][] = [
      [{ type: "bought", playerId: "ana", tileIndex: 1, price: 60 }, "buy"],
      [{ type: "built", playerId: "ana", tileIndex: 1, buildings: 1, cost: 50 }, "build"],
      [{ type: "auctionWon", playerId: "ana", tileIndex: 1, price: 60 }, "sold"],
      [{ type: "wentToJail", playerId: "ana", reason: "card" }, "jail"],
    ];
    for (const [event, sound] of events) for (const me of [null, "ana", "ben", NOBODY]) expect(soundOf(event, me)).toBe(sound);
  });

  it("is one sound for a purchase, not one more for its payment", () => {
    for (const reason of ["purchase", "auction", "building", "trade", "bankruptcy"] as const) {
      expect(soundOf(pays("ana", "bank", reason), null)).toBeNull();
      expect(soundOf(pays("ana", "bank", reason), "ana")).toBeNull();
    }
  });
});

describe("the sounds themselves", () => {
  it.each(Object.entries(SOUNDS))("%s is short and quiet", (_name, parts) => {
    expect(parts.length).toBeGreaterThan(0);
    for (const part of parts) {
      expect(part.at + part.length).toBeLessThanOrEqual(1.1);
      expect(part.volume).toBeGreaterThan(0);
      expect(part.volume).toBeLessThanOrEqual(0.2);
      // The ramps in sound.ts need a moment to rise, and pitches a speaker can play.
      expect(part.length).toBeGreaterThan(0.01);
      expect(part.pitch).toBeGreaterThan(60);
    }
  });
});

describe("spacing", () => {
  it("plays different events of one moment one after the other", () => {
    const spacing = new Spacing();
    expect(spacing.place("gain", 10)).toBe(10);
    expect(spacing.place("pay", 10)).toBe(10 + EVENT_GAP);
    expect(spacing.place("turn", 10)).toBe(10 + 2 * EVENT_GAP);
  });

  it("plays a sound once when everyone pays at the same moment", () => {
    const spacing = new Spacing();
    spacing.place("card", 10);
    expect(spacing.place("pay", 10)).not.toBeNull();
    for (let i = 0; i < 4; i++) expect(spacing.place("pay", 10)).toBeNull();
    expect(spacing.place("pay", 12)).toBe(12);
  });

  it("drops what would come too late to belong to anything", () => {
    const spacing = new Spacing();
    const names: SoundName[] = ["gain", "pay", "owe", "buy", "build", "card", "auction"];
    expect(names.map((name) => spacing.place(name, 0)).filter((at) => at === null)).toHaveLength(2);
  });

  it("keeps steps on their tile, thinned out when a piece runs very fast", () => {
    const spacing = new Spacing();
    spacing.place("gain", 10);
    expect(spacing.place("step", 10)).toBe(10);
    expect(spacing.place("step", 10.06)).toBeNull();
    expect(spacing.place("step", 10.12)).toBe(10.12);
    expect(spacing.place("pay", 11)).toBe(11);
  });
});

describe("a piece's footsteps", () => {
  const of = (piece: TokenName) => footstepsOf(LOOKS.city.motions(piece)!);

  it("are a light step for the dog, a stomp for Vaultor", () => {
    expect(of("dog")).toEqual({ each: ["step"] });
    expect(of("vaultor")).toEqual({ each: ["stomp"] });
  });

  it("are a creeping spy tune for Vesper, after a bad feeling as she sets off, and keep to her tiles", () => {
    expect(of("vesper")).toEqual({ start: "creepStart", each: ["creep1", "creep2", "creep3", "creep4"] });
    // Each of her notes a different one, low, and over before her next step (320 ms a tile).
    const pitches = of("vesper").each.map((name) => SOUNDS[name][0]!.pitch);
    expect(new Set(pitches).size).toBe(4);
    for (const name of of("vesper").each) for (const part of SOUNDS[name]) expect(part.at + part.length).toBeLessThanOrEqual(0.35);
    const spacing = new Spacing();
    expect(spacing.place("creep1", 5)).toBe(5);
    expect(spacing.place("creepStart", 5)).toBe(5);
    expect(spacing.place("creep2", 5.32)).toBe(5.32);
  });
});

describe("what calls a player back from another tab", () => {
  const turn = (playerId: string): GameEvent => ({ type: "turnStarted", playerId }) as GameEvent;
  const bought = { type: "bought", playerId: "p2", tileIndex: 1, price: 60 } as GameEvent;

  it("is their own turn or an offer to them, whatever else happened", () => {
    expect(callOf([bought, turn("p1")], "p1")).toBe("turn");
    expect(callOf([{ type: "tradeOffered", from: "p2", to: "p1" } as unknown as GameEvent, bought], "p1")).toBe("offer");
  });

  it("is nothing for what others do", () => {
    expect(callOf([bought, turn("p2")], "p1")).toBeNull();
    expect(callOf([], "p1")).toBeNull();
  });
});

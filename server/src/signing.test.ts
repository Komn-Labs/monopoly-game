import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEV_VERSION, type GameStart, type Move } from "@game/shared";
import { Signer, canonicalJson, keyProblem, signerFor } from "./signing.js";

const signer = new Signer("a-long-secret-key-for-tests");
const start: GameStart = { seats: [{ id: "p1", name: "Ana", color: "#f00" }], settings: { auctions: false }, seed: "seed-1" };
const move: Move = { seq: 1, playerId: "p1", action: { type: "roll" }, random: 42 };

describe("canonical JSON", () => {
  it("writes the same text whatever order the keys came in", () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } })).toBe(canonicalJson({ a: { c: null, d: [1, { y: 2, z: 1 }] }, b: 1 }));
    expect(canonicalJson({ a: undefined, b: 1 })).toBe(canonicalJson({ b: 1 }));
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });
});

describe("signing", () => {
  it("accepts what it signed, wherever the signature is kept", () => {
    const signed = { ...move, sig: signer.signMove("ABCD", "seed-1", move) };
    expect(signer.moveIsValid("ABCD", "seed-1", signed)).toBe(true);
    // Reordering the keys, as a JSON round trip might, changes nothing.
    expect(signer.moveIsValid("ABCD", "seed-1", JSON.parse(JSON.stringify({ sig: signed.sig, random: 42, action: { type: "roll" }, playerId: "p1", seq: 1 })))).toBe(true);
    const begun = { ...start, sig: signer.signStart("ABCD", start) };
    expect(signer.startIsValid("ABCD", begun)).toBe(true);
  });

  it("refuses a move that was changed in any part, moved to another room or game, or never signed", () => {
    const sig = signer.signMove("ABCD", "seed-1", move);
    expect(signer.moveIsValid("ABCD", "seed-1", { ...move, sig: undefined })).toBe(false);
    for (const changed of [{ seq: 2 }, { playerId: "p2" }, { random: 43 }, { action: { type: "buy" } as const }]) {
      expect(signer.moveIsValid("ABCD", "seed-1", { ...move, ...changed, sig })).toBe(false);
    }
    expect(signer.moveIsValid("WXYZ", "seed-1", { ...move, sig })).toBe(false);
    expect(signer.moveIsValid("ABCD", "seed-2", { ...move, sig })).toBe(false);
    expect(signer.moveIsValid("ABCD", "seed-1", { ...move, sig: 5 as never })).toBe(false);
    expect(new Signer("another-long-secret-key!!").moveIsValid("ABCD", "seed-1", { ...move, sig })).toBe(false);
  });

  it("refuses a start that was changed", () => {
    const sig = signer.signStart("ABCD", start);
    expect(signer.startIsValid("ABCD", { ...start, sig })).toBe(true);
    expect(signer.startIsValid("ABCD", { ...start, seed: "seed-2", sig })).toBe(false);
    expect(signer.startIsValid("ABCD", { ...start, seats: [{ ...start.seats[0]!, name: "Eve" }], sig })).toBe(false);
    expect(signer.startIsValid("ABCD", { ...start, settings: {}, sig })).toBe(false);
    expect(signer.startIsValid("WXYZ", { ...start, sig })).toBe(false);
  });

  it("derives a seat's token: the same for the same seat, different for any other, and not guessable from the room", () => {
    expect(signer.tokenFor("ABCD", "p1")).toBe(signer.tokenFor("ABCD", "p1"));
    expect(signer.tokenFor("ABCD", "p1")).not.toBe(signer.tokenFor("ABCD", "p2"));
    expect(signer.tokenFor("ABCD", "p1")).not.toBe(signer.tokenFor("WXYZ", "p1"));
    expect(signer.tokenIsValid("ABCD", "p1", signer.tokenFor("ABCD", "p1"))).toBe(true);
    expect(signer.tokenIsValid("ABCD", "p2", signer.tokenFor("ABCD", "p1"))).toBe(false);
    expect(signer.tokenIsValid("ABCD", "p1", undefined)).toBe(false);
  });
});

describe("a server without a good key", () => {
  const LIVE = "3f2a9c1b";

  it("doesn't start when it is live, so that nobody can bring back a made-up game", () => {
    expect(() => signerFor(undefined, LIVE)).toThrow("MOVE_KEY is not set");
    expect(() => signerFor("", LIVE)).toThrow("MOVE_KEY is not set");
  });

  it("isn't put live at all: Cloudflare refuses the deploy", () => {
    expect(readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8")).toMatch(/^\s*"secrets": \{ "required": \["MOVE_KEY"\] \}/m);
  });

  it("starts in development, where nothing is signed", () => {
    expect(signerFor(undefined, DEV_VERSION)).toBeUndefined();
    expect(keyProblem(undefined, DEV_VERSION)).toBeNull();
  });

  it("doesn't start with a key that is too short, live or not, and never says the key", () => {
    for (const version of [LIVE, DEV_VERSION]) {
      expect(() => signerFor("fifteen-letters", version)).toThrow(/^MOVE_KEY must be at least 16 characters$/);
    }
  });

  it("signs with a good one", () => {
    const key = "sixteen-letters!";
    expect(signerFor(key, LIVE)!.tokenFor("ABCD", "p1")).toBe(new Signer(key).tokenFor("ABCD", "p1"));
  });
});

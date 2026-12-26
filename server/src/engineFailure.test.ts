/** What stays of a room when the engine itself fails on a move: nothing that players would see differently. */
import { expect, it, vi } from "vitest";
import type { Move } from "@game/shared";
import { RoomStore } from "./rooms.js";
import { playMoves } from "./testing/moves.js";

let failsAt = Infinity;
vi.mock("@game/shared", async (original) => {
  const real = await original<typeof import("@game/shared")>();
  const applyMove: typeof real.applyMove = (state, move) => {
    if (move.seq === failsAt) throw new Error("a bug in the engine");
    return real.applyMove(state, move);
  };
  return { ...real, applyMove };
});

it("a longer copy it fails on halfway adds none of its moves, so everyone still has the same game", () => {
  const store = new RoomStore();
  const ana = store.create("Ana", 2, "private");
  const { code } = ana.room;
  const ben = store.join(code, "Ben");
  store.start(code, ana.seat.id);
  playMoves(store, code, 5);
  const copy = (seated: typeof ana, moves: number) => {
    const game = store.game(code)!;
    return structuredClone({ room: store.get(code)!, seatId: seated.seat.id, token: seated.token, game: { start: game.start, moves: game.moves.slice(0, moves) as Move[] } });
  };
  const [short, long] = [copy(ana, 2), copy(ben, 5)];

  const restarted = new RoomStore();
  // The first copy back: no room without a game stays behind.
  failsAt = 1;
  expect(() => restarted.restore(short)).toThrow("a bug in the engine");
  expect(restarted.get(code)).toBeUndefined();
  failsAt = Infinity;
  restarted.restore(short);
  const before = restarted.followed(code)!.state;
  failsAt = 4;
  expect(() => restarted.restore(long)).toThrow("a bug in the engine");
  expect(restarted.game(code)!.moves).toHaveLength(2);
  expect(restarted.followed(code)!.state).toEqual(before);
  failsAt = Infinity;
  expect(restarted.restore(long).added).toHaveLength(3);
  expect(restarted.game(code)).toEqual(store.game(code));
});

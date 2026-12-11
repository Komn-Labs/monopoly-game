/**
 * The shared message types reach the browser's socket: a wrong message name
 * or payload is a type error. The checks are the `@ts-expect-error` lines,
 * which `npm run typecheck` fails on if the line beneath them compiles.
 */
import { describe, expectTypeOf, it } from "vitest";
import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, ErrorCode, Move, Room, ServerToClientEvents } from "@game/shared";

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Never called: it only has to compile. */
function clientSide(socket: GameSocket) {
  socket.emit("room:create", { name: "Ana", maxPlayers: 4, visibility: "private" }, (reply) => {
    if (reply.ok) {
      expectTypeOf(reply.room).toEqualTypeOf<Room>();
      expectTypeOf(reply.seatId).toBeString();
    } else {
      expectTypeOf(reply.error.code).toEqualTypeOf<ErrorCode>();
      expectTypeOf(reply.error.message).toBeString();
    }
  });
  socket.emit("room:join", { code: "kxbw", name: "Ben" }, () => {});
  socket.emit("room:settings", { settings: { startingCash: 2000 } }, () => {});
  socket.emit("game:start", () => {});
  socket.emit("game:move", { action: { type: "bid", amount: 10 } }, (reply) => {
    if (reply.ok) expectTypeOf(reply.seq).toBeNumber();
  });
  socket.emit("room:leave", () => {});

  // @ts-expect-error no such message
  socket.emit("room:jion", { code: "KXBW", name: "Ben" }, () => {});
  // @ts-expect-error joining needs a name
  socket.emit("room:join", { code: "KXBW" }, () => {});
  // @ts-expect-error a bid needs an amount
  socket.emit("game:move", { action: { type: "bid" } }, () => {});
  // @ts-expect-error not a setting
  socket.emit("room:settings", { settings: { freeParkingCash: true } }, () => {});
  // @ts-expect-error the game starts with the room's settings, which everyone has seen
  socket.emit("game:start", { settings: { startingCash: 2000 } }, () => {});
  // @ts-expect-error the sender is taken from the connection, never from the message
  socket.emit("game:move", { action: { type: "roll" }, playerId: "p2" }, () => {});

  socket.on("game:move", (move) => {
    expectTypeOf(move).toEqualTypeOf<Move>();
  });
  socket.on("room:updated", (room) => {
    expectTypeOf(room.hostId).toBeString();
  });
  // @ts-expect-error the server never sends a game state (SPEC.md Part 2, C)
  socket.on("game:state", () => {});
}

describe("message types in the browser", () => {
  it("compile against Socket.IO's client types", () => {
    expectTypeOf(clientSide).toBeFunction();
  });
});

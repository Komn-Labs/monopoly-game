/**
 * The shared message types reach the server's sockets: a wrong message name
 * or payload is a type error. The checks are the `@ts-expect-error` lines,
 * which `npm run typecheck` fails on if the line beneath them compiles.
 */
import { describe, expectTypeOf, it } from "vitest";
import type { GameAction, Move, Room } from "@game/shared";
import type { GameSocket, Hub } from "./hub.js";

const room: Room = {
  code: "KXBW",
  visibility: "public",
  maxPlayers: 4,
  seats: [{ id: "p1", name: "Ana", color: "#e53935" }],
  hostId: "p1",
  settings: { startingCash: 1500, auctions: true, doubleRentOnFullSet: true, holidayPot: false, collectRentInJail: true, themeId: "city" },
  started: false,
  away: [],
};
const move: Move = { seq: 1, playerId: "p1", action: { type: "roll" }, random: 7 };

/** Never called: it only has to compile. */
function serverSide(hub: Hub, socket: GameSocket) {
  socket.on("room:join", (request, reply) => {
    expectTypeOf(request).toEqualTypeOf<{ code: string; name: string; ticket?: string }>();
    reply({ ok: true, room, seatId: "p1", token: "secret", game: null });
    reply({ ok: false, error: { code: "full", message: "Room KXBW is full" } });
    // @ts-expect-error a joined reply needs the player's seat
    reply({ ok: true, room, token: "secret", game: null });
    // @ts-expect-error and the seat's token
    reply({ ok: true, room, seatId: "p1", game: null });
    // @ts-expect-error not an error code
    reply({ ok: false, error: { code: "room-full", message: "" } });
  });
  socket.on("game:move", (request, reply) => {
    expectTypeOf(request.action).toEqualTypeOf<GameAction>();
    reply({ ok: true, seq: 1 });
  });
  socket.on("room:leave", (reply) => reply({ ok: true }));

  // @ts-expect-error no such message
  socket.on("room:jion", () => {});

  hub.to(room.code).emit("room:updated", room);
  hub.to(room.code).emit("game:move", move);
  hub.to(room.code).emit("game:started", { seats: room.seats, settings: { auctions: false }, seed: "abc" });
  // @ts-expect-error a move needs its random value
  hub.to(room.code).emit("game:move", { seq: 1, playerId: "p1", action: { type: "roll" } });
  // @ts-expect-error not an action
  hub.to(room.code).emit("game:move", { ...move, action: { type: "cheat" } });
  // @ts-expect-error the server never sends a game state (SPEC.md Part 2, C)
  hub.to(room.code).emit("game:state", {});
  // @ts-expect-error "room:create" is sent by browsers, not the server
  socket.emit("room:create", { name: "Ana", maxPlayers: 4, visibility: "private" }, () => {});
}

describe("message types on the server", () => {
  it("compile against the server's hub", () => {
    expectTypeOf(serverSide).toBeFunction();
  });
});

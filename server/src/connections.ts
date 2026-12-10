/**
 * Connects each player's socket to the room store: one handler per message in
 * `shared/src/protocol.ts`. The player's seat comes from their connection,
 * never from a message, and moves go to everyone in the room in order. A
 * watcher is in the room's Socket.IO room too, so gets the same updates and
 * moves, but holds no seat and so can send no moves. The server never runs
 * the rules (SPEC.md Part 2, C).
 */
import type { Server, Socket } from "socket.io";
import { ROOM_VISIBILITIES, type ClientToServerEvents, type Reply, type ReplyTo, type ServerToClientEvents } from "@game/shared";
import { GuessLimit, RoomError, type RoomStore } from "./rooms.js";

/** What the server remembers about a connection: the seat it holds, or the room it watches. */
export interface SocketData {
  seat?: { code: string; id: string };
  /** The code of the room this connection watches. */
  watching?: string;
}

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Runs a request and answers it: what it gives back, or the room's refusal.
 * A sender that left out the reply callback gets no answer, and can't crash
 * the server.
 */
function answer<T extends object>(reply: unknown, run: () => T): void {
  let result: Reply<T>;
  try {
    result = { ok: true, ...run() };
  } catch (error) {
    if (!(error instanceof RoomError)) console.error(error);
    result = {
      ok: false,
      error:
        error instanceof RoomError
          ? { code: error.reason, message: error.message }
          : { code: "server-error", message: "Something went wrong on the server; please try again" },
    };
  }
  if (typeof reply === "function") (reply as ReplyTo<T>)(result);
}

const badMessage = (message: string) => new RoomError("bad-message", message);

export function handleConnections(io: GameServer, store: RoomStore): void {
  /** Each open room's watchers, to tell them when it closes. */
  const watchers = new Map<string, Set<GameSocket>>();

  /** The last player left: the watchers stop watching and are told. */
  const roomClosed = (code: string) => {
    for (const watcher of watchers.get(code) ?? []) {
      watcher.data.watching = undefined;
      void watcher.leave(code);
      watcher.emit("room:closed", code);
    }
    watchers.delete(code);
  };

  io.on("connection", (socket: GameSocket) => {
    const guesses = new GuessLimit();
    /** The seat this connection holds; refuses a request that needs one. */
    const seat = () => {
      if (!socket.data.seat) throw new RoomError("not-in-room", "You aren't in a room");
      return socket.data.seat;
    };
    const notSeated = () => {
      if (socket.data.seat || socket.data.watching) {
        throw new RoomError("already-in-room", "You are already in a room; leave it first");
      }
    };
    const sitDown = (code: string, id: string) => {
      socket.data.seat = { code, id };
      void socket.join(code);
    };
    /** Tells everyone in the room how it is now, if it is still open. */
    const roomUpdated = (code: string) => {
      const room = store.get(code);
      if (room) io.to(code).emit("room:updated", room);
    };
    const leave = () => {
      const watched = socket.data.watching;
      if (watched) {
        socket.data.watching = undefined;
        watchers.get(watched)?.delete(socket);
        void socket.leave(watched);
      }
      const held = socket.data.seat;
      if (!held) return;
      socket.data.seat = undefined;
      void socket.leave(held.code);
      if (store.leave(held.code, held.id)) roomUpdated(held.code);
      else roomClosed(held.code);
    };

    socket.on("ping", () => {
      socket.emit("pong", Date.now());
    });

    socket.on("room:create", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (
          !isRecord(request) ||
          typeof request.name !== "string" ||
          typeof request.maxPlayers !== "number" ||
          !ROOM_VISIBILITIES.includes(request.visibility as never)
        ) {
          throw badMessage("Creating a room needs a name, a number of players, and public or private");
        }
        const { room, seat: created } = store.create(request.name, request.maxPlayers, request.visibility as never);
        sitDown(room.code, created.id);
        return { room, seatId: created.id };
      });
    });

    socket.on("room:join", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (!isRecord(request) || typeof request.code !== "string" || typeof request.name !== "string") {
          throw badMessage("Joining a room needs its code and a name");
        }
        const { code, name } = request;
        const { room, seat: joined } = guesses.check(() => store.join(code, name));
        sitDown(room.code, joined.id);
        // The others hear about the new player; the player gets the room in the reply.
        socket.to(room.code).emit("room:updated", room);
        return { room, seatId: joined.id };
      });
    });

    socket.on("room:watch", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (!isRecord(request) || typeof request.code !== "string") throw badMessage("Watching a room needs its code");
        const { code } = request;
        const watching = guesses.check(() => store.watch(code));
        const room = watching.room.code;
        socket.data.watching = room;
        void socket.join(room);
        const set = watchers.get(room) ?? new Set();
        set.add(socket);
        watchers.set(room, set);
        return watching;
      });
    });

    socket.on("rooms:list", (reply) => {
      answer(reply, () => ({ rooms: store.list() }));
    });

    socket.on("room:leave", (reply) => {
      answer(reply, () => {
        if (!socket.data.watching) seat();
        leave();
        return {};
      });
    });

    socket.on("game:start", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("Starting a game needs its settings");
        const start = store.start(code, id, request.settings);
        roomUpdated(code);
        io.to(code).emit("game:started", start);
        return {};
      });
    });

    socket.on("game:move", (request: unknown, reply) => {
      answer(reply, () => {
        const { code, id } = seat();
        if (!isRecord(request)) throw badMessage("A move needs an action");
        // The sender is the connection's seat: a playerId in the message is ignored.
        const move = store.move(code, id, request.action);
        io.to(code).emit("game:move", move);
        return { seq: move.seq };
      });
    });

    // Passed on to the others in the room as it is: who has which offer open. No reply.
    socket.on("offer:looking", (request: unknown) => {
      const held = socket.data.seat;
      if (!held || !store.game(held.code) || !isRecord(request)) return;
      const { offerId } = request;
      if (offerId !== null && !(typeof offerId === "number" && Number.isSafeInteger(offerId))) return;
      socket.to(held.code).emit("offer:looking", { playerId: held.id, offerId });
    });

    // Until rejoining exists (step 6.5), a dropped connection gives up its seat.
    socket.on("disconnect", leave);
  });
}

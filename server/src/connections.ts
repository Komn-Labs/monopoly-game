/**
 * Connects each player's socket to the room store: one handler per message in
 * `shared/src/protocol.ts`. The player's seat comes from their connection,
 * never from a message, and moves go to everyone in the room in order. A
 * watcher is in the room's Socket.IO room too, so gets the same updates and
 * moves, but holds no seat and so can send no moves. The server never runs
 * the rules (SPEC.md Part 2, C).
 *
 * A lost connection keeps its seat, marked away, for the player to come back
 * to with the seat's token (`room:rejoin`). Before the game starts, a seat
 * away for `seatGraceMs` is given up; during the game it is kept (the clock
 * that removes a player is step 6.6), and a room with nobody connected for
 * `emptyRoomMs` closes.
 */
import type { Server, Socket } from "socket.io";
import {
  DEV_VERSION,
  OLD_VERSION,
  ROOM_VISIBILITIES,
  versionsMatch,
  type ClientToServerEvents,
  type PlayerId,
  type Reply,
  type ReplyTo,
  type ServerToClientEvents,
} from "@game/shared";
import { GuessLimit, RoomError, type RoomStore } from "./rooms.js";

/** What the server remembers about a connection: the seat it holds, or the room it watches. */
export interface SocketData {
  seat?: { code: string; id: PlayerId };
  /** The code of the room this connection watches. */
  watching?: string;
}

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

export interface ConnectionOptions {
  /** This server's game version; pages with another are refused (DEV_VERSION refuses none). */
  version?: string;
  /** Before the game starts, a seat whose connection is lost is given up after this long. */
  seatGraceMs?: number;
  /** A started room with no player connected closes after this long. */
  emptyRoomMs?: number;
}

export const SEAT_GRACE_MS = 30_000;
export const EMPTY_ROOM_MS = 10 * 60_000;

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

export function handleConnections(io: GameServer, store: RoomStore, options: ConnectionOptions = {}): void {
  const { version = DEV_VERSION, seatGraceMs = SEAT_GRACE_MS, emptyRoomMs = EMPTY_ROOM_MS } = options;
  /** The connection holding each seat now. */
  const holders = new Map<PlayerId, GameSocket>();
  /** Timers that give up an away seat (by seat) or close a room nobody is connected to (by code). */
  const seatTimers = new Map<PlayerId, NodeJS.Timeout>();
  const roomTimers = new Map<string, NodeJS.Timeout>();

  const stopTimer = <K>(timers: Map<K, NodeJS.Timeout>, key: K) => {
    clearTimeout(timers.get(key));
    timers.delete(key);
  };

  /** Tells everyone in the room how it is now, if it is still open. */
  const roomUpdated = (code: string) => {
    const room = store.get(code);
    if (room) io.to(code).emit("room:updated", room);
  };

  /**
   * The room is gone: everyone still in it (watchers, and players when the
   * game can't go on) is told, with why, and is no longer in it.
   */
  const roomClosed = (code: string, message: string) => {
    io.to(code).emit("room:closed", { code, message });
    for (const socket of io.sockets.adapter.rooms.get(code) ?? []) {
      const member = io.sockets.sockets.get(socket);
      if (!member) continue;
      if (member.data.seat?.code === code) holders.delete(member.data.seat.id);
      member.data.seat = undefined;
      member.data.watching = undefined;
    }
    io.in(code).socketsLeave(code);
    stopTimer(roomTimers, code);
  };

  /** A player gives up their seat (or it is given up for them); the last one out closes the room. */
  const freeSeat = (code: string, id: PlayerId) => {
    stopTimer(seatTimers, id);
    holders.delete(id);
    if (store.leave(code, id)) roomUpdated(code);
    else roomClosed(code, `Room ${code} closed: every player left`);
  };

  io.use((socket, next) => {
    const auth: unknown = socket.handshake.auth;
    if (versionsMatch(isRecord(auth) ? auth.version : undefined, version)) next();
    else next(new Error(OLD_VERSION));
  });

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
    /** This connection takes the seat; a connection that held it before (another tab) is told it no longer does. */
    const sitDown = (code: string, id: PlayerId) => {
      const before = holders.get(id);
      if (before && before !== socket) {
        before.data.seat = undefined;
        void before.leave(code);
        before.emit("seat:replaced");
      }
      holders.set(id, socket);
      stopTimer(seatTimers, id);
      stopTimer(roomTimers, code);
      socket.data.seat = { code, id };
      void socket.join(code);
    };
    const stopWatching = () => {
      const watched = socket.data.watching;
      if (!watched) return;
      socket.data.watching = undefined;
      void socket.leave(watched);
    };
    const leave = () => {
      stopWatching();
      const held = socket.data.seat;
      if (!held) return;
      socket.data.seat = undefined;
      void socket.leave(held.code);
      freeSeat(held.code, held.id);
    };
    /** The connection was lost: the seat waits for its player (`room:rejoin`). */
    const lost = () => {
      stopWatching();
      const held = socket.data.seat;
      if (!held) return;
      socket.data.seat = undefined;
      holders.delete(held.id);
      const room = store.disconnect(held.code, held.id);
      if (!room) return;
      roomUpdated(held.code);
      if (!room.started) {
        const timer = setTimeout(() => {
          seatTimers.delete(held.id);
          if (store.isAway(held.code, held.id)) freeSeat(held.code, held.id);
        }, seatGraceMs);
        seatTimers.set(held.id, timer);
      } else if (store.allAway(held.code)) {
        stopTimer(roomTimers, held.code);
        const timer = setTimeout(() => {
          roomTimers.delete(held.code);
          if (!store.allAway(held.code)) return;
          store.close(held.code);
          roomClosed(held.code, `Room ${held.code} closed: no player was connected`);
        }, emptyRoomMs);
        roomTimers.set(held.code, timer);
      }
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
        const { room, seat: created, token } = store.create(request.name, request.maxPlayers, request.visibility as never);
        sitDown(room.code, created.id);
        return { room, seatId: created.id, token };
      });
    });

    socket.on("room:join", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (!isRecord(request) || typeof request.code !== "string" || typeof request.name !== "string") {
          throw badMessage("Joining a room needs its code and a name");
        }
        const { code, name } = request;
        const { room, seat: joined, token } = guesses.check(() => store.join(code, name));
        sitDown(room.code, joined.id);
        // The others hear about the new player; the player gets the room in the reply.
        socket.to(room.code).emit("room:updated", room);
        return { room, seatId: joined.id, token };
      });
    });

    socket.on("room:rejoin", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        if (!isRecord(request) || typeof request.code !== "string" || typeof request.token !== "string") {
          throw badMessage("Coming back to a seat needs the room's code and the seat's token");
        }
        const { code, token } = request;
        const rejoined = guesses.check(() => store.rejoin(code, token));
        sitDown(rejoined.room.code, rejoined.seatId);
        socket.to(rejoined.room.code).emit("room:updated", rejoined.room);
        return rejoined;
      });
    });

    socket.on("room:restore", (request: unknown, reply) => {
      answer(reply, () => {
        notSeated();
        let restored;
        try {
          restored = store.restore(request);
        } catch (error) {
          if (error instanceof RoomError && error.reason === "moves-differ") {
            const code = (request as { room: { code: string } }).room.code.trim().toUpperCase();
            store.close(code);
            roomClosed(code, error.message);
          }
          throw error;
        }
        const { rejoined, added } = restored;
        const { code } = rejoined.room;
        // The others back before this browser missed these moves: they get them in order.
        for (const move of added) io.to(code).emit("game:move", move);
        sitDown(code, rejoined.seatId);
        socket.to(code).emit("room:updated", rejoined.room);
        return rejoined;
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

    socket.on("disconnect", lost);
  });
}

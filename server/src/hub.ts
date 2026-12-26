/**
 * The open connections and the rooms they are in: what each sends goes to its
 * handlers, and a message can go to one connection or to everyone in a room.
 * It knows nothing of the game (connections.ts does) or of Cloudflare: whoever
 * runs it gives it a `Line` for each connection (worker.ts gives it
 * WebSockets, the tests lines in memory), so the server can move elsewhere.
 */
import {
  CLOSED_BY_SERVER,
  CLOSED_OLD_VERSION,
  OLD_VERSION,
  PING,
  PING_EVERY_MS,
  PONG,
  SILENT_MS,
  WELCOME,
  decodeFrame,
  encodeAnswer,
  encodeMessage,
  eventIn,
  type ClientToServerEvents,
  type PlayerId,
  type ServerToClientEvents,
} from "@game/shared";
import { sourceOf } from "./addresses.js";
import { maxFrame } from "./limits.js";

/** One connection as the hub writes to it. */
export interface Line {
  send(text: string): void;
  close(code: number, reason: string): void;
}

/** What the server remembers about a connection: the seat it holds, or the room it watches. */
export interface SocketData {
  seat?: { code: string; id: PlayerId };
  /** The code of the room this connection watches. */
  watching?: string;
}

type Sent = keyof ServerToClientEvents;
type Received = keyof ClientToServerEvents;

/** Sends a message; `encodeMessage` runs once however many get it. */
export interface Outlet {
  emit<E extends Sent>(event: E, ...args: Parameters<ServerToClientEvents[E]>): void;
}

/** Sees each message before its handler; false: it goes no further. The last argument is the answer's function, if one is wanted. */
export type Screen = (event: string, args: unknown[]) => boolean;

/** How the hub hears that nothing is wrong with a line (tests shorten it). */
export interface Heartbeat {
  pingEveryMs: number;
  silentMs: number;
}

/** What a frame that isn't a message, or is far too long for one, is called, for the screen to count; no handler has this name. */
const UNREADABLE = "";

export class GameSocket implements Outlet {
  readonly data: SocketData = {};
  /** When anything last came from this connection, and when it was last asked for a sign. */
  heardAt = Date.now();
  pingedAt = Date.now();
  private gone = false;
  private readonly handlers = new Map<string, (...args: never[]) => void>();
  private screened: Screen = () => true;
  private lost: () => void = () => {};

  constructor(
    private readonly hub: Hub,
    private readonly line: Line,
    /** Where it comes from (addresses.ts): the same for every connection from one internet address. */
    readonly source: string,
  ) {}

  /** The message types are what a page should send: check them, as anything can arrive. */
  on<E extends Received>(event: E, handler: ClientToServerEvents[E]): void {
    this.handlers.set(event, handler);
  }

  screen(screen: Screen): void {
    this.screened = screen;
  }

  /** Runs once when the connection ends, however it does; it is out of its rooms by then. */
  onLost(lost: () => void): void {
    this.lost = lost;
  }

  emit<E extends Sent>(event: E, ...args: Parameters<ServerToClientEvents[E]>): void {
    this.write(encodeMessage(event, args));
  }

  /** Everyone in the room but this connection. */
  to(room: string): Outlet {
    return this.hub.to(room, this);
  }

  join(room: string): void {
    if (!this.gone) this.hub.enter(room, this);
  }

  leave(room: string): void {
    this.hub.exit(room, this);
  }

  /** Text for this connection, as it is. A line that fails is taken as lost, and never stops a message to the others. */
  write(text: string): void {
    if (this.gone) return;
    try {
      this.line.send(text);
    } catch {
      // The line is told of its end by whoever runs it, or by its silence.
    }
  }

  /** Something arrived: a message, or a sign of life. */
  receive(data: unknown): void {
    if (this.gone) return;
    this.heardAt = Date.now();
    if (data === PONG) return;
    if (typeof data !== "string") return this.disconnect(1003, "not text");
    // Too long for what it says it is: not even read.
    const frame = data.length > maxFrame(eventIn(data)) ? null : decodeFrame(data);
    const message = frame && "event" in frame ? frame : { event: UNREADABLE, args: [data], id: undefined };
    const { event, id } = message;
    const args = [...message.args];
    if (id !== undefined) {
      let answered = false;
      args.push((reply: unknown) => {
        if (answered) return;
        answered = true;
        this.write(encodeAnswer(id, reply));
      });
    }
    if (!this.screened(event, args)) return;
    try {
      this.handlers.get(event)?.(...(args as never[]));
    } catch (error) {
      console.error(error); // one connection's message must not stop the others' games
    }
  }

  /** The server ends the connection. */
  disconnect(code = CLOSED_BY_SERVER, reason = "closed by the server"): void {
    if (this.gone) return;
    try {
      this.line.close(code, reason);
    } catch {
      // closed already
    }
    this.ended();
  }

  /** The connection is over: whoever runs the line says so. */
  ended(): void {
    if (this.gone) return;
    this.gone = true;
    this.hub.forget(this);
    this.lost();
  }
}

export class Hub {
  private readonly sockets = new Set<GameSocket>();
  private readonly rooms = new Map<string, Set<GameSocket>>();
  private admits: (version: unknown) => boolean = () => true;
  private connected: (socket: GameSocket) => void = () => {};
  private heart: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly heartbeat: Heartbeat = { pingEveryMs: PING_EVERY_MS, silentMs: SILENT_MS }) {}

  /** Which pages may connect, by their game version. */
  admit(admits: (version: unknown) => boolean): void {
    this.admits = admits;
  }

  onConnection(connected: (socket: GameSocket) => void): void {
    this.connected = connected;
  }

  /** A new connection from a page of this version, at this internet address; the caller passes on what arrives (`receive`) and its end (`ended`). */
  open(line: Line, version: unknown, address?: string | null): GameSocket {
    const socket = new GameSocket(this, line, sourceOf(address));
    if (!this.admits(version)) {
      // A browser can't read why a connection was refused, so it is opened and closed with the reason.
      socket.disconnect(CLOSED_OLD_VERSION, OLD_VERSION);
      return socket;
    }
    this.sockets.add(socket);
    this.connected(socket);
    socket.write(WELCOME);
    this.heart ??= setInterval(() => this.beat(), this.heartbeat.pingEveryMs / 5);
    return socket;
  }

  to(room: string, except?: GameSocket): Outlet {
    return {
      emit: (event, ...args) => {
        const members = this.members(room).filter((socket) => socket !== except);
        if (members.length === 0) return;
        const text = encodeMessage(event, args);
        for (const socket of members) socket.write(text);
      },
    };
  }

  /** The connections in the room now. */
  members(room: string): GameSocket[] {
    return [...(this.rooms.get(room) ?? [])];
  }

  enter(room: string, socket: GameSocket): void {
    const members = this.rooms.get(room) ?? new Set();
    this.rooms.set(room, members.add(socket));
  }

  exit(room: string, socket: GameSocket): void {
    const members = this.rooms.get(room);
    members?.delete(socket);
    if (members?.size === 0) this.rooms.delete(room);
  }

  forget(socket: GameSocket): void {
    for (const room of [...this.rooms.keys()]) this.exit(room, socket);
    this.sockets.delete(socket);
    if (this.sockets.size === 0) {
      clearInterval(this.heart);
      this.heart = undefined;
    }
  }

  /** Asks each quiet connection for a sign of life, and ends those that gave none. */
  private beat(): void {
    const now = Date.now();
    for (const socket of [...this.sockets]) {
      if (now - socket.heardAt >= this.heartbeat.silentMs) socket.disconnect(CLOSED_BY_SERVER, "silent");
      else if (now - socket.pingedAt >= this.heartbeat.pingEveryMs) {
        socket.pingedAt = now;
        socket.write(PING);
      }
    }
  }
}

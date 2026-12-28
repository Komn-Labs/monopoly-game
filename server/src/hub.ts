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
  idIn,
  type ClientToServerEvents,
  type PlayerId,
  type ServerToClientEvents,
} from "@game/shared";
import { sourceOf } from "./addresses.js";
import { countryOf } from "./countries.js";
import { maxFrame } from "./limits.js";
import type { OwnRequests } from "./playerApi.js";
import type { Visit } from "./stats/visits.js";

/** One connection as the hub writes to it. */
export interface Line {
  send(text: string): void;
  close(code: number, reason: string): void;
}

/** Where a connection comes from, as whoever runs the hub knows it. */
export interface From {
  /** The internet address. */
  address?: string | null;
  /** The country, as Cloudflare says it. */
  country?: string | null;
  /** The browser's name for itself (User-Agent), and the address its page came from (Origin). */
  agent?: string | null;
  origin?: string | null;
  /** What the page says: on what it is shown, and which page it is (client/src/visit.ts). Anything can stand here. */
  device?: string | null;
  page?: string | null;
  /** The code in the home page's address, if it was opened by a link for a post (stats/links.ts). */
  link?: string | null;
  /** `1`: this page just crashed (client/src/socket.ts, `CrashNotice`), and connects only to say so. */
  crashed?: string | null;
}

/** What the server remembers about a connection: the seat it holds, or the room it watches. */
export interface SocketData {
  seat?: { code: string; id: PlayerId };
  /** The code of the room this connection watches. */
  watching?: string;
  /** Their part in the day's numbers. */
  visit?: Visit;
}

type Sent = keyof ServerToClientEvents;
type Requests = ClientToServerEvents & OwnRequests;
type Received = keyof Requests;

/** Sends a message; `encodeMessage` runs once however many get it. */
export interface Outlet {
  emit<E extends Sent>(event: E, ...args: Parameters<ServerToClientEvents[E]>): void;
}

/** Why a message goes no further: the answer to its sender, and whether the connection ends with it. */
export interface Refusal {
  answer: object;
  end: boolean;
}

/** Looks at each message before its handler; null lets it through. */
export interface Screen {
  /** By its name and length alone, before it is read. `tooLong`: longer than any message of this name. */
  unread(event: string, length: number, tooLong: boolean): Refusal | null;
  /** By what is in it. */
  read(event: string, args: readonly unknown[]): Refusal | null;
}

/** How the hub hears that nothing is wrong with a line (tests shorten it). */
export interface Heartbeat {
  pingEveryMs: number;
  silentMs: number;
}

/** What a text that doesn't begin as a message does is called, for the screen to count; no handler has this name. */
const UNREADABLE = "";

export class GameSocket implements Outlet {
  readonly data: SocketData = {};
  /** When anything last came from this connection, and when it was last asked for a sign. */
  heardAt = Date.now();
  pingedAt = Date.now();
  private answered = true;
  private gone = false;
  private readonly handlers = new Map<string, (...args: never[]) => void>();
  private screened: Screen = { unread: () => null, read: () => null };
  private lost: () => void = () => {};

  constructor(
    private readonly hub: Hub,
    private readonly line: Line,
    /** Where it comes from (addresses.ts): the same for every connection from one internet address. */
    readonly source: string,
    /** Its country (countries.ts), for the admin page only: never tell a player. */
    readonly country: string,
  ) {}

  /** The message types are what a page should send: check them, as anything can arrive. */
  on<E extends Received>(event: E, handler: Requests[E]): void {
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
    if (data === PONG) {
      // One for each question: a page can send more.
      if (!this.answered) this.hub.answered(this.heardAt - this.pingedAt);
      this.answered = true;
      return;
    }
    if (typeof data !== "string") return this.disconnect(1003, "not text");
    // Reading a text can take a hundred times as long as this, and all games wait meanwhile.
    const event = eventIn(data) ?? UNREADABLE;
    const tooLong = data.length > maxFrame(event);
    if (this.refused(this.screened.unread(event, data.length, tooLong), idIn(data))) return;
    if (tooLong || event === UNREADABLE) return;
    const frame = decodeFrame(data);
    if (!frame || !("event" in frame)) return;
    const { id } = frame;
    if (this.refused(this.screened.read(event, frame.args), id)) return;
    const args = [...frame.args];
    if (id !== undefined) {
      let answered = false;
      args.push((reply: unknown) => {
        if (answered) return;
        answered = true;
        this.write(encodeAnswer(id, reply));
      });
    }
    try {
      this.hub.running(this, () => this.handlers.get(event)?.(...(args as never[])));
    } catch (error) {
      console.error(error); // one connection's message must not stop the others' games
      this.hub.failed();
    }
  }

  /** Asks for a sign of life. */
  ping(now: number): void {
    this.pingedAt = now;
    this.answered = false;
    this.write(PING);
  }

  private refused(refusal: Refusal | null, id: number | undefined): boolean {
    if (!refusal) return false;
    if (id !== undefined) this.write(encodeAnswer(id, refusal.answer));
    if (refusal.end) this.disconnect();
    return true;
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
    this.hub.running(this, () => this.lost());
  }
}

export class Hub {
  private readonly sockets = new Set<GameSocket>();
  private readonly rooms = new Map<string, Set<GameSocket>>();
  private admits: (version: unknown) => boolean = () => true;
  private connected: (socket: GameSocket, from: From) => void = () => {};
  private heart: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly heartbeat: Heartbeat = { pingEveryMs: PING_EVERY_MS, silentMs: SILENT_MS }) {}

  /** How many pages are connected. */
  get size(): number {
    return this.sockets.size;
  }

  /** Which pages may connect, by their game version. */
  admit(admits: (version: unknown) => boolean): void {
    this.admits = admits;
  }

  /** How to run what a connection asked for, or what its end brings about. */
  running: (socket: GameSocket, run: () => void) => void = (_socket, run) => run();

  /** A page answered a sign-of-life question, after so many ms there and back. */
  answered: (ms: number) => void = () => {};
  /** A message hit an error in its handler. */
  failed: () => void = () => {};

  /** `from` is only for that moment: keep nothing of it (SPEC.md Part 2, C5). */
  onConnection(connected: (socket: GameSocket, from: From) => void): void {
    this.connected = connected;
  }

  /** A new connection from a page of this version; the caller passes on what arrives (`receive`) and its end (`ended`). */
  open(line: Line, version: unknown, from: From = {}): GameSocket {
    const socket = new GameSocket(this, line, sourceOf(from.address), countryOf(from.country));
    if (!this.admits(version)) {
      // A browser can't read why a connection was refused, so it is opened and closed with the reason.
      socket.disconnect(CLOSED_OLD_VERSION, OLD_VERSION);
      return socket;
    }
    this.sockets.add(socket);
    this.connected(socket, from);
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
        socket.ping(now);
      }
    }
  }
}

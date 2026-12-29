/**
 * Connections in memory, for tests: the page's own `Connection` at one end and
 * the server's `Hub` at the other, with nothing of Cloudflare or the network
 * between. Like a network, everything arrives later and in the order it was
 * sent. `npm run check:worker` does the same over real WebSockets.
 */
import { Connection, type ConnectionOptions, type SocketLike } from "../../../client/src/connection.js";
import type { From, GameSocket, Hub } from "../hub.js";

/** The servers running now, by address. */
const servers = new Map<string, TestServer>();
let lastAddress = 0;

const later = (run: () => void) => void setImmediate(run);

/** One end of a line, as a browser's WebSocket. */
class TestSocket implements SocketLike {
  private readonly onMessage: Array<(event: { data: unknown }) => void> = [];
  private readonly onClose: Array<(event: { code: number }) => void> = [];
  private closed = false;
  /** A line that carries nothing any more, though neither end was told (a phone out of its Wi-Fi). */
  dead = false;
  private peer: GameSocket | undefined;

  constructor(server: TestServer | undefined, version: string, from: From | undefined) {
    later(() => {
      if (this.closed) return;
      if (!server || server.stopped) return this.end(1006);
      server.sockets.add(this);
      const line = {
        send: (text: string) => later(() => !this.closed && !this.dead && this.onMessage.forEach((listen) => listen({ data: text }))),
        close: (code: number) => later(() => !this.dead && this.end(code)),
      };
      this.peer = server.hub.open(line, version, from);
    });
  }

  send(text: string): void {
    if (!this.closed && !this.dead) later(() => !this.dead && this.peer?.receive(text));
  }

  close(): void {
    this.end(1000);
  }

  /** The line ends: this end hears it at once, the server after what was sent before. */
  end(code: number): void {
    if (this.closed) return;
    this.closed = true;
    if (!this.dead) later(() => this.peer?.ended());
    this.onClose.forEach((listen) => listen({ code }));
  }

  addEventListener(type: "message" | "close", listener: (event: never) => void): void {
    if (type === "message") this.onMessage.push(listener as (event: { data: unknown }) => void);
    else this.onClose.push(listener as (event: { code: number }) => void);
  }
}

/** A server the tests connect to; `address` of one that stopped starts the next in its place. */
export class TestServer {
  readonly sockets = new Set<TestSocket>();
  stopped = false;

  constructor(
    readonly hub: Hub,
    readonly address = `test-${++lastAddress}`,
  ) {
    servers.set(address, this);
  }

  /** Stops as in a crash: every line drops, and nobody answers any more. */
  stop(): void {
    this.stopped = true;
    if (servers.get(this.address) === this) servers.delete(this.address);
    for (const socket of this.sockets) socket.end(1006);
  }
}

const current = new WeakMap<Connection, TestSocket>();

/** Connects as the page does; `from`: what Cloudflare would say of the player. */
export function connect(address: string, version = "dev", options: Partial<ConnectionOptions> = {}, from?: From): Connection {
  const connection: Connection = new Connection({
    retryMs: 20,
    longestRetryMs: 50,
    ...options,
    open: () => {
      const socket = new TestSocket(servers.get(address), version, from);
      current.set(connection, socket);
      return socket;
    },
  });
  connection.connect();
  return connection;
}

/** The connection drops by itself; the page tries again. */
export const dropLine = (connection: Connection): void => current.get(connection)!.end(1006);
/** The line goes dead: neither end hears the other, or that it ended. */
export const killLine = (connection: Connection): void => {
  current.get(connection)!.dead = true;
};

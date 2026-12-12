import { afterEach, describe, expect, it } from "vitest";
import { io, type Socket } from "socket.io-client";
import { retryNow } from "./socket.js";

/** Nothing listens on this port, so every try fails at once. */
const NO_SERVER = "http://127.0.0.1:1";

describe("trying the server again", () => {
  let socket: Socket | undefined;
  afterEach(() => {
    socket?.disconnect();
  });

  const nextFailure = (target: Socket) => new Promise<void>((resolve) => target.once("connect_error", () => resolve()));

  it("tries at once, even while Socket.IO waits between its own tries", async () => {
    socket = io(NO_SERVER, { reconnectionDelay: 60_000, reconnectionDelayMax: 60_000 });
    await nextFailure(socket);
    const again = nextFailure(socket);
    retryNow(socket);
    await again;
  });

  it("keeps trying by itself afterwards", async () => {
    socket = io(NO_SERVER, { reconnectionDelay: 50, reconnectionDelayMax: 50 });
    await nextFailure(socket);
    retryNow(socket);
    await nextFailure(socket);
    await nextFailure(socket);
  });
});

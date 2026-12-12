import { describe, expect, it } from "vitest";
import { serverOrigin } from "./serverAddress.js";

describe("the server's address from the build setting", () => {
  const said: string[] = [];
  const warn = (message: string) => void said.push(message);

  it("unset or empty: this page's own address (the dev proxy)", () => {
    expect(serverOrigin(undefined, warn)).toBeUndefined();
    expect(serverOrigin(" ", warn)).toBeUndefined();
  });

  it("the server's origin, as given or with a trailing slash", () => {
    expect(serverOrigin("https://boardgame-server.onrender.com", warn)).toBe("https://boardgame-server.onrender.com");
    expect(serverOrigin("https://boardgame-server.onrender.com/", warn)).toBe("https://boardgame-server.onrender.com");
    expect(serverOrigin("http://127.0.0.1:3001", warn)).toBe("http://127.0.0.1:3001");
  });

  it("only the origin: a path would be taken for a Socket.IO namespace and never reach the game", () => {
    said.length = 0;
    expect(serverOrigin("https://boardgame-server.onrender.com/api", warn)).toBe("https://boardgame-server.onrender.com");
    expect(said).toHaveLength(1);
  });

  it("not an address: this page's own, and says why", () => {
    said.length = 0;
    expect(serverOrigin("boardgame-server.onrender.com", warn)).toBeUndefined();
    expect(serverOrigin("ftp://boardgame-server.onrender.com", warn)).toBeUndefined();
    expect(said).toHaveLength(2);
  });
});

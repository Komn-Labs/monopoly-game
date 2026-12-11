import { describe, expect, it } from "vitest";
import { normalizeCode, parseRoute, roomPath } from "./route.js";

describe("parseRoute", () => {
  it("reads / as the home page, whatever else is in the address", () => {
    expect(parseRoute("/", "")).toEqual({ page: "home" });
    expect(parseRoute("/", "?online")).toEqual({ page: "home" });
  });

  it("reads /local as the one-screen game, and so a replay link made before the home page (/?seed=)", () => {
    expect(parseRoute("/local", "")).toEqual({ page: "local" });
    expect(parseRoute("/local/", "?seed=abc")).toEqual({ page: "local" });
    expect(parseRoute("/", "?seed=abc")).toEqual({ page: "local" });
  });

  it("reads /room/CODE as a room, with the code in capitals", () => {
    expect(parseRoute("/room/ABCD", "")).toEqual({ page: "room", code: "ABCD" });
    expect(parseRoute("/room/kqwxzt", "")).toEqual({ page: "room", code: "KQWXZT" });
    expect(parseRoute("/room/ABCD/", "")).toEqual({ page: "room", code: "ABCD" });
  });

  it("treats anything that can't be a room link as the home page", () => {
    for (const path of ["/room", "/room/", "/room/ab", "/room/ABCD1", "/room/A B C D", "/room/ABCD/extra", "/rooms/ABCD", "/other", "/locally"]) {
      expect(parseRoute(path, "")).toEqual({ page: "home" });
    }
  });
});

describe("room addresses", () => {
  it("roomPath and parseRoute agree", () => {
    expect(parseRoute(roomPath("abcdef"), "")).toEqual({ page: "room", code: "ABCDEF" });
  });

  it("normalizeCode trims and capitalises, as the server does", () => {
    expect(normalizeCode(" abcd ")).toBe("ABCD");
  });
});

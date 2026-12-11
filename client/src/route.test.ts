import { describe, expect, it } from "vitest";
import { isOnline, normalizeCode, parseRoute, roomPath } from "./route.js";

describe("parseRoute", () => {
  it("reads / as the home page, and ?online as its online page", () => {
    expect(parseRoute("/", "")).toEqual({ page: "home", online: false });
    expect(parseRoute("/", "?seed=abc")).toEqual({ page: "home", online: false });
    expect(parseRoute("/", "?online")).toEqual({ page: "home", online: true });
  });

  it("reads /room/CODE as a room, with the code in capitals", () => {
    expect(parseRoute("/room/ABCD", "")).toEqual({ page: "room", code: "ABCD" });
    expect(parseRoute("/room/kqwxzt", "")).toEqual({ page: "room", code: "KQWXZT" });
    expect(parseRoute("/room/ABCD/", "")).toEqual({ page: "room", code: "ABCD" });
  });

  it("treats anything that can't be a room link as the home page", () => {
    for (const path of ["/room", "/room/", "/room/ab", "/room/ABCD1", "/room/A B C D", "/room/ABCD/extra", "/rooms/ABCD", "/other"]) {
      expect(parseRoute(path, "")).toEqual({ page: "home", online: false });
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

  it("a room and ?online are played online; the plain home page is the one-screen game", () => {
    expect(isOnline(parseRoute("/room/ABCD", ""))).toBe(true);
    expect(isOnline(parseRoute("/", "?online"))).toBe(true);
    expect(isOnline(parseRoute("/", ""))).toBe(false);
  });
});

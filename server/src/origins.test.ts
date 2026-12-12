import { describe, expect, it } from "vitest";
import { parseOrigins } from "./origins.js";

describe("CLIENT_ORIGIN", () => {
  it("unset or empty: no cross-site pages (the page is served from the server's own address, or the dev proxy)", () => {
    expect(parseOrigins(undefined)).toBeUndefined();
    expect(parseOrigins("")).toBeUndefined();
    expect(parseOrigins("  ")).toBeUndefined();
  });

  it("one page's address, as the browser sends it (no trailing slash)", () => {
    expect(parseOrigins("https://boardgame.pages.dev/")).toEqual(["https://boardgame.pages.dev"]);
  });

  it("several, separated by commas, with spaces allowed", () => {
    expect(parseOrigins(" https://boardgame.pages.dev , https://play.example.com,")).toEqual([
      "https://boardgame.pages.dev",
      "https://play.example.com",
    ]);
  });

  it("keeps a port, for checking on your own computer", () => {
    expect(parseOrigins("http://127.0.0.1:5174")).toEqual(["http://127.0.0.1:5174"]);
  });

  it.each([
    ["not an address", "boardgame.pages.dev"],
    ["another kind of address", "ftp://boardgame.pages.dev"],
    ["a path", "https://boardgame.pages.dev/room"],
    ["a query", "https://boardgame.pages.dev/?x=1"],
  ])("refuses %s, saying what is wrong, so a bad setting stops the server at once", (_name, value) => {
    expect(() => parseOrigins(value)).toThrow(/CLIENT_ORIGIN/);
  });
});

import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { afterEach, vi } from "vitest";
import { doneReading, followLink, followToRead, inviteLink, normalizeCode, parseRoute, readRoomCode, roomPath } from "./route.js";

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

  it("reads /privacy and /terms as the pages to read", () => {
    for (const page of ["privacy", "terms"]) for (const path of [`/${page}`, `/${page}/`]) expect(parseRoute(path, "")).toEqual({ page });
    expect(parseRoute("/privacy/x", "")).toEqual({ page: "home" });
  });

  it("reads /admin as the admin page", () => {
    for (const path of ["/admin", "/admin/"]) expect(parseRoute(path, "")).toEqual({ page: "admin", view: "" });
    expect(parseRoute("/admin/visitors", "")).toEqual({ page: "admin", view: "visitors" });
    expect(parseRoute("/administrator", "")).toEqual({ page: "home" });
    for (const path of ["/admin/live/KXBWQZ", "/admin/live/kxbwqz/"]) expect(parseRoute(path, "")).toEqual({ page: "admin", view: "live", room: "KXBWQZ" });
    for (const path of ["/admin/live/ABC", "/admin/live/AB1D", "/admin/live/ABCD/x", "/admin/games/ABCD"]) expect(parseRoute(path, ""), path).toEqual({ page: "home" });
  });

  it("treats anything that can't be a room link as the home page", () => {
    for (const path of ["/room", "/room/", "/room/ab", "/room/ABCD1", "/room/A B C D", "/room/ABCD/extra", "/rooms/ABCD", "/other", "/locally"]) {
      expect(parseRoute(path, "")).toEqual({ page: "home" });
    }
  });
});

describe("a room code typed or pasted", () => {
  it.each([
    ["kxbw", "KXBW"],
    ["gqa zpl", "GQAZPL"],
    [" GQA-ZPL. ", "GQAZPL"],
    ["https://play.example.com/room/GQAZPL", "GQAZPL"],
    ["Come and play Spinit with me: room GQAZPL https://play.example.com/room/GQAZPL", "GQAZPL"],
    ["", ""],
  ])("%s is %s", (typed, code) => expect(readRoomCode(typed)).toBe(code));
});

describe("room addresses", () => {
  it("roomPath and parseRoute agree", () => {
    expect(parseRoute(roomPath("abcdef"), "")).toEqual({ page: "room", code: "ABCDEF" });
  });

  it("the invite link is the room's address on the page's own origin, and opens that room", () => {
    const link = inviteLink("https://play.example.com", "kxbwqz");
    expect(link).toBe("https://play.example.com/room/KXBWQZ");
    const url = new URL(link);
    expect(parseRoute(url.pathname, url.search)).toEqual({ page: "room", code: "KXBWQZ" });
  });

  it("normalizeCode trims and capitalises, as the server does", () => {
    expect(normalizeCode(" abcd ")).toBe("ABCD");
  });
});

describe("followLink", () => {
  afterEach(() => vi.unstubAllGlobals());
  const click = (over: Partial<Parameters<typeof followLink>[0]> = {}) => ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, preventDefault: vi.fn(), ...over });
  /** A page at "/" whose history and popstate we can watch. */
  const page = () => {
    const pushed: string[] = [];
    const events: string[] = [];
    vi.stubGlobal("window", {
      location: { pathname: "/", search: "" },
      history: { pushState: (_: unknown, __: string, path: string) => pushed.push(path), replaceState: () => {} },
      dispatchEvent: (event: Event) => events.push(event.type),
    });
    vi.stubGlobal("PopStateEvent", class { type = "popstate"; });
    return { pushed, events };
  };

  it("goes to the page without loading it: the click is taken over and the route changes", () => {
    const { pushed, events } = page();
    const event = click();
    followLink(event, "/local");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(pushed).toEqual(["/local"]);
    expect(events).toEqual(["popstate"]);
  });

  it("leaves a click that means something else alone (a new tab, a new window, the middle button)", () => {
    const { pushed } = page();
    for (const over of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const event = click(over);
      followLink(event, "/local");
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(pushed).toEqual([]);
  });

  it("a page to read goes back to where it was opened from, over any others opened from it, or home if it was opened by itself", () => {
    const went: Array<string | number> = [];
    let state: unknown = null;
    const location = { pathname: "/room/ABCD", search: "" };
    vi.stubGlobal("window", {
      location,
      history: { get state() { return state; }, pushState: (now: unknown, _: string, path: string) => { state = now; location.pathname = path; went.push(path); }, go: (by: number) => went.push(by) },
      dispatchEvent: () => {},
    });
    vi.stubGlobal("PopStateEvent", class {});
    followToRead(click(), "/privacy");
    followToRead(click(), "/terms");
    doneReading(click());
    expect(went.splice(0)).toEqual(["/privacy", "/terms", -2]);
    location.pathname = "/privacy";
    state = null;
    followToRead(click(), "/terms");
    doneReading(click());
    expect(went).toEqual(["/terms", "/"]);
  });

  it("is on every link between the home page and a game on one screen: a page loaded anew is a browser error with no internet", () => {
    const screens = new URL("./screens/", import.meta.url);
    const links = readdirSync(screens)
      .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
      .flatMap((file) => readFileSync(new URL(file, screens), "utf8").match(/<a\s[^>]*href=(?:\{LOCAL\}|\{HOME\}|"\/(?:local)?")[\s\S]*?<\/a>/g) ?? []);
    expect(links.length).toBeGreaterThanOrEqual(5);
    for (const link of links) {
      // The crash page loads the page anew on purpose, to start clean.
      if (link.includes("secondary-button")) continue;
      expect(link).toMatch(/followLink\(|goTo\(|doneReading/);
    }
  });
});

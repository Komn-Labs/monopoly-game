import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Wanted } from "./socket.js";

/** A connection that only counts what it is asked. */
function counting() {
  const calls: string[] = [];
  return { calls, connect: () => void calls.push("connect"), disconnect: () => void calls.push("disconnect") };
}

describe("Wanted", () => {
  it("opens nothing until a page wants the connection", () => {
    const connection = counting();
    const wanted = new Wanted(connection);
    expect(connection.calls).toEqual([]);
    expect(wanted.any).toBe(false);
  });

  it("the first page to want it opens it; the last to stop closes it", () => {
    const connection = counting();
    const wanted = new Wanted(connection);
    const first = wanted.want();
    const second = wanted.want();
    expect(connection.calls).toEqual(["connect"]);
    first();
    expect(connection.calls).toEqual(["connect"]);
    expect(wanted.any).toBe(true);
    second();
    expect(connection.calls).toEqual(["connect", "disconnect"]);
    expect(wanted.any).toBe(false);
  });

  it("stopping twice counts once, so another page's connection is not closed", () => {
    const connection = counting();
    const wanted = new Wanted(connection);
    const first = wanted.want();
    wanted.want();
    first();
    first();
    expect(connection.calls).toEqual(["connect"]);
    expect(wanted.any).toBe(true);
  });

  it("a page that comes back after the connection closed opens it again (home, a game on one screen, home)", () => {
    const connection = counting();
    const wanted = new Wanted(connection);
    wanted.want()();
    wanted.want();
    expect(connection.calls).toEqual(["connect", "disconnect", "connect"]);
  });
});

/** What no browser test here can see: which pages ask for the server. */
describe("which pages want the server", () => {
  const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

  it("the page does not connect when it loads", () => {
    const code = source("./socket.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    // The block that runs when the page loads only listens; it wakes the connection only when the page is shown again or the network is back, and only if wanted.
    const loading = code.slice(code.indexOf("if (typeof window"), code.indexOf("export function useServerConnection"));
    expect(loading).not.toMatch(/^\s{2}socket\.connect\(\);/m);
    // It wakes the connection (asks it a question, or tries at once) only if a page wants the server, and only for a page being looked at.
    expect(loading).toMatch(/if \(wanted\.any && document\.visibilityState === "visible"\) socket\.wake\(\)/);
    for (const event of ["online", "pageshow", "visibilitychange"]) expect(loading).toContain(`"${event}", wake`);
    expect(code).not.toMatch(/^socket\.connect\(\)/m);
  });

  it("the online pages ask for it and the one-screen game does not", () => {
    const app = source("./App.tsx");
    const local = app.slice(app.indexOf("function LocalApp"), app.indexOf("const LOBBY_THEME"));
    expect(app).toContain('const online = route.page === "home" || route.page === "room";');
    expect(local).not.toContain("useServerConnection");
    expect(local).not.toContain("useOnlineGame");
  });

  it("is asked for outside the crash guard: a crashed online page stays connected, so the seat is kept until the reload", () => {
    const app = source("./App.tsx");
    const outer = app.slice(app.indexOf("export function App()"), app.indexOf("function LocalApp"));
    expect(outer).toContain("useServerConnection(");
    expect(outer.indexOf("useServerConnection(")).toBeLessThan(outer.indexOf("<CrashGuard>"));
    expect(app.match(/useServerConnection\(/g)).toHaveLength(1);
  });
});

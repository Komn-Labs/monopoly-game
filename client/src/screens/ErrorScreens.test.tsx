import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BackOnlineNote, CrashGuard, ConnectionBannerView, ConnectivityNote, OfflineNote, ProblemScreen, RemovedNotice, ServerDownScreen, ServerNote } from "./ErrorScreens.js";
import { LoadingScreen } from "../loading/LoadingScreen.js";

/** The words on each button. */
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, text]) => text);
const noop = () => {};

describe("the error screens", () => {
  it("a room not found explains and goes home", () => {
    const html = renderToStaticMarkup(<ProblemScreen problem={{ kind: "not-found", code: "ZZZZZZ" }} onWatch={noop} onHome={noop} />);
    expect(html).toContain("Room not found");
    expect(html).toContain("ZZZZZZ");
    expect(buttons(html)).toEqual(["Go to the home page"]);
  });

  it("a full room and a started game offer to watch first", () => {
    for (const kind of ["full", "game-started"] as const) {
      const html = renderToStaticMarkup(<ProblemScreen problem={{ kind, code: "ABCD" }} onWatch={noop} onHome={noop} />);
      expect(buttons(html)).toEqual(["Watch the game", "Go to the home page"]);
    }
  });

  it("Watch watches the room the screen names, and home goes home", () => {
    const done: string[] = [];
    const screen = ProblemScreen({ problem: { kind: "full", code: "ABCD" }, onWatch: (code) => done.push(`watch ${code}`), onHome: () => done.push("home") });
    const found: { type: unknown; props: { onClick?: () => void; children?: unknown } }[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node !== "object" || node === null || !("props" in node)) return;
      found.push(node as (typeof found)[number]);
      walk((node as (typeof found)[number]).props.children);
    };
    walk(screen);
    for (const button of found.filter((e) => e.type === "button")) button.props.onClick!();
    expect(done).toEqual(["watch ABCD", "home"]);
  });

  it("leaving a room says why", () => {
    const html = renderToStaticMarkup(<ProblemScreen problem={{ kind: "left-room", message: "Your seat was given up while you were away" }} onWatch={noop} onHome={noop} />);
    expect(html).toContain("Your seat was given up while you were away");
    expect(buttons(html)).toEqual(["Go to the home page"]);
  });

  it("server down: try again, or play on one screen", () => {
    const html = renderToStaticMarkup(<ServerDownScreen onRetry={noop} />);
    expect(html).toContain("Can&#x27;t reach the game server");
    expect(buttons(html)).toEqual(["Try again"]);
    expect(html).toContain('href="/local"');
  });
});

describe("the note while the server isn't connected yet", () => {
  it("says connecting at first, then that it is waking up and the page can be used meanwhile", () => {
    expect(renderToStaticMarkup(<ServerNote server="connecting" />)).toContain("Connecting to the server");
    const waking = renderToStaticMarkup(<ServerNote server="waking" />);
    expect(waking).toContain("Waking up the game server");
    expect(waking).toContain("type your name meanwhile");
    expect(waking).toContain('role="status"');
  });

  it("says nothing once connected (and the down screen takes over after that)", () => {
    expect(renderToStaticMarkup(<ServerNote server="connected" />)).toBe("");
    expect(renderToStaticMarkup(<ServerNote server="down" />)).toBe("");
  });
});

describe("the note while the device is offline", () => {
  const offline = renderToStaticMarkup(<ConnectivityNote server="offline" />);

  it("says so, and that the page connects by itself, not that a server is waking", () => {
    expect(offline).toContain("You&#x27;re offline.");
    expect(offline).toContain("connects to the game server by itself when your internet is back");
    expect(offline).toContain('role="status"');
    for (const wrong of ["waking", "Waking", "usually under a minute", "Connecting to the server"]) expect(offline).not.toContain(wrong);
  });

  it("points to the one-screen game, which works without internet", () => {
    expect(offline).toContain('href="/local"');
    expect(offline).toContain("Play on one screen");
    expect(offline).toContain("works without internet");
    expect(renderToStaticMarkup(<OfflineNote />)).toBe(offline);
  });

  it("is a banner with a picture (a crossed-out cloud), so it reads as a status and not as a stray paragraph", () => {
    expect(offline).toContain("connectivity-note--offline");
    expect(offline).toMatch(/<svg[^>]*aria-hidden/);
    expect(offline).toContain("M4 4l16 16"); // the line through the cloud
    // Neutral, not an error: no alert role, nothing red.
    expect(offline).not.toContain('role="alert"');
  });

  it("is styled on its own: the banner looks the same on the home page, the invite page and the loading page", () => {
    const css = readFileSync(new URL("./lobby.css", import.meta.url), "utf8");
    const rules = [...css.matchAll(/([^{}]*connectivity-note[^{]*)\{/g)].map(([, selector]) => selector!.trim());
    expect(rules.length).toBeGreaterThanOrEqual(4);
    // A rule tied to one page (".front .connectivity-note") leaves the others plain text with a stray icon.
    for (const selector of rules) expect(selector).not.toMatch(/\.(front|loading-page|lobby-page|room|app)\b/);
    // And it doesn't borrow the small text of an ordinary note.
    expect(offline).not.toContain("online__note");
    expect(css).toMatch(/\.connectivity-note \{[^}]*display: flex;/);
  });

  it("has no second note under the rooms or the form: the banner at the top is the only one", () => {
    expect(renderToStaticMarkup(<ServerNote server="offline" />)).toBe("");
  });

  it("says nothing when there is internet (and never at first, before it has gone)", () => {
    for (const server of ["connected", "connecting", "waking", "down"] as const) {
      expect(renderToStaticMarkup(<ConnectivityNote server={server} />)).toBe("");
    }
  });

  it("the 'back online' banner says so, with a tick, in its own colour", () => {
    const back = renderToStaticMarkup(<BackOnlineNote />);
    expect(back).toContain("You&#x27;re back online.");
    expect(back).toContain("connectivity-note--online");
    expect(back).toContain('role="status"');
    expect(back).not.toContain("M4 4l16 16");
  });

  it("takes the whole loading page too when getting back into a game with no internet", () => {
    const page = renderToStaticMarkup(<LoadingScreen kind="rejoin" server="offline" />);
    expect(page).toContain("You&#x27;re offline.");
    expect(page).not.toContain("The city is waking up");
    // With internet, the same page still tells the wake-up.
    expect(renderToStaticMarkup(<LoadingScreen kind="rejoin" server="waking" />)).toContain("Getting back to your game");
  });
});

describe("the connection banner", () => {
  const banner = (connected: boolean, outOfStep = false) =>
    renderToStaticMarkup(<ConnectionBannerView connected={connected} outOfStep={outOfStep} onRetry={noop} onReload={noop} />);

  it("shows nothing while connected", () => {
    expect(banner(true)).toBe("");
  });

  it("says the seat is kept while reconnecting, with Try now", () => {
    expect(banner(false)).toContain("Your seat is kept");
    expect(buttons(banner(false))).toEqual(["Try now"]);
  });

  it("promises no seat to who only watches", () => {
    const html = renderToStaticMarkup(<ConnectionBannerView connected={false} outOfStep={false} watching onRetry={noop} onReload={noop} />);
    expect(html).toContain("go on watching");
    expect(html).not.toContain("seat");
  });

  it("a game out of step with the server asks for a reload, connected or not", () => {
    for (const connected of [true, false]) {
      expect(banner(connected, true)).toContain("out of step");
      expect(buttons(banner(connected, true))).toEqual(["Reload"]);
    }
  });
});

describe("taken out of the game", () => {
  it("says why, and offers to keep watching or leave", () => {
    const html = renderToStaticMarkup(<RemovedNotice reason="idle" onWatch={noop} onLeave={noop} />);
    expect(html).toContain("You&#x27;re out of the game");
    expect(html).toContain("didn&#x27;t play for too long");
    expect(buttons(html)).toEqual(["Keep watching", "Leave the room"]);
  });
});

describe("a crash anywhere in the page", () => {
  it("shows a page with Reload instead of a blank screen", () => {
    expect(CrashGuard.getDerivedStateFromError()).toEqual({ crashed: true });
    const guard = new CrashGuard({ children: <p>BOARD-HERE</p> });
    expect(renderToStaticMarkup(<>{guard.render()}</>)).toContain("BOARD-HERE");
    guard.state = { crashed: true };
    const html = renderToStaticMarkup(<>{guard.render()}</>);
    expect(html).toContain("Something went wrong");
    expect(buttons(html)).toEqual(["Reload"]);
    expect(html).not.toContain("BOARD-HERE");
  });
});

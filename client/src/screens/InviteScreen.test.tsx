import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { InviteLink, InviteLinkView, type CopyState } from "./InviteLink.js";
import { InviteScreen } from "./InviteScreen.js";

const lobby: OnlineLobby = {
  status: "lobby",
  connected: true,
  comingBack: false,
  giveUpComingBack: () => {},
  resumable: null,
  resume: async () => {},
  forgetResumable: () => {},
  error: null,
  problem: null,
  server: "connected",
  dismissProblem: () => {},
  retry: () => {},
  create: async () => {},
  join: async () => {},
  watch: async () => {},
};
const invite = (changes: Partial<OnlineLobby> = {}) => renderToStaticMarkup(<InviteScreen lobby={{ ...lobby, ...changes }} code="KXBWQZ" />);
/** The words on each button and whether it is disabled. */
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs, inside]) => ({ text: inside!.replace(/<[^>]+>/g, ""), disabled: /disabled/.test(attrs!) }));

describe("the invite page a room's link opens", () => {
  it("names the room and asks only for a nickname, then Join, with watching and the home page offered", () => {
    const html = invite();
    expect(html).toContain("You&#x27;re invited to room");
    expect(html).toContain("KXBWQZ");
    expect(html).toContain("Your name");
    expect(buttons(html).map((b) => b.text)).toEqual(["Join Room", "Just watch"]);
    expect(html).toContain('href="/"');
    // None of the home page's other ways in: one thing to do.
    for (const other of ["Quick Play", "Create Room", "Join by Code", "Browse public rooms", "Room code"]) expect(html).not.toContain(other);
  });

  it("is the home page's own look: the same scene, logo and line, with the short links", () => {
    const html = invite();
    for (const part of ["home__scene", "home__logo", "Own the kingdom", ">Privacy<", ">Terms<"]) expect(html).toContain(part);
    // Nothing is open in it: the phone's Back leaves for the home page (nativeApp/backButton.ts).
    expect(html).not.toContain("home--open");
  });

  it("can't Join without a name (this browser has none remembered here)", () => {
    expect(buttons(invite()).find((b) => b.text === "Join Room")!.disabled).toBe(true);
    expect(buttons(invite()).find((b) => b.text === "Just watch")!.disabled).toBe(false);
  });

  it("waits while the server isn't connected, and says why a join failed", () => {
    const offline = invite({ connected: false, server: "connecting" });
    expect(buttons(offline).every((b) => b.disabled)).toBe(true);
    expect(offline).toContain("Connecting to the server");
    expect(invite({ error: "The game has already started" })).toContain("The game has already started");
  });

  it("offline, says so at once and keeps the name box, with the way to play on one screen", () => {
    const html = invite({ connected: false, server: "offline" });
    expect(html).toContain("You&#x27;re offline.");
    expect(html).toContain('href="/local"');
    expect(html).not.toContain("waking");
    expect(html).toContain("Your name");
    expect(buttons(html).find((b) => b.text === "Join Room")!.disabled).toBe(true);
  });

  it("while the server wakes, says so and keeps the name box: the player types while it wakes", () => {
    const html = invite({ connected: false, server: "waking" });
    expect(html).toContain("Waking up the game server");
    expect(html).toContain("Your name");
    expect(html).not.toMatch(/<input[^>]*disabled/);
    // Its place is the waiting's, as on the home page.
    expect(html).not.toContain("Just watch");
  });

  it("shows only 'getting back' while this tab returns to its own seat", () => {
    const html = invite({ comingBack: true });
    expect(html).toContain("Getting back to your game");
    expect(html).not.toContain("Your name");
  });
});

describe("the invite link in the waiting room", () => {
  const view = (state: CopyState) => renderToStaticMarkup(<InviteLinkView link="https://x.test/room/KXBW" state={state} onCopy={() => {}} />);

  it("is a Copy invite link button, with the link as its tooltip", () => {
    expect(view("idle")).toContain(">Copy invite link<");
    expect(view("idle")).toContain('title="https://x.test/room/KXBW"');
    expect(renderToStaticMarkup(<InviteLinkView link="x" label="Invite" state="idle" onCopy={() => {}} />)).toContain(">Invite<");
  });

  it("says when it was copied, and shows the link to select when it couldn't be", () => {
    expect(view("copied")).toContain("✓ Copied");
    expect(view("copied")).toContain("Link copied");
    expect(view("failed")).toContain("select the link and copy it");
    expect(view("failed")).toContain('value="https://x.test/room/KXBW"');
    expect(view("failed")).toContain("readOnly");
    expect(view("idle")).not.toContain("copied");
    expect(view("idle")).not.toContain("<input");
  });
});

describe("InviteScreen: a seat from a closed tab", () => {
  const seat = { code: "KXBWQZ", name: "Ann", started: false };
  it("offers the seat when it is this room's own", () => {
    expect(invite({ resumable: seat })).toContain("Go back to your game");
  });
  it("offers nothing for another room's seat, so the invite is about this room", () => {
    expect(invite({ resumable: { ...seat, code: "ABCD" } })).not.toContain("Go back to your game");
  });
});

describe("the invite link on a phone (13.1)", () => {
  const SHARE_PICTURE = "M8.7 10.8l6.6-4M8.7 13.2l6.6 4";
  const phoneTools = { touch: true, share: async () => {} };

  it("shows the share picture where the phone's share sheet opens, and the link picture where it copies", () => {
    expect(renderToStaticMarkup(<InviteLinkView link="x" state="idle" sharing onCopy={() => {}} />)).toContain(SHARE_PICTURE);
    expect(renderToStaticMarkup(<InviteLinkView link="x" state="idle" onCopy={() => {}} />)).not.toContain(SHARE_PICTURE);
  });

  it("opens the share sheet on a touch screen that has one, and copies on a computer", () => {
    const html = (tools: { touch: boolean; share?: () => Promise<void> }) => renderToStaticMarkup(<InviteLink code="KXBWQZ" origin="https://x.test" share={() => tools} />);
    expect(html(phoneTools)).toContain(SHARE_PICTURE);
    expect(html({ touch: false, share: async () => {} })).not.toContain(SHARE_PICTURE);
    expect(html({ touch: true })).not.toContain(SHARE_PICTURE);
  });
});


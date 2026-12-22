import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLAYER_COLORS, THEMES, type Room, type RoomListing } from "@game/shared";
import type { OnlineLobby, OnlineWaiting } from "../game/useOnlineGame.js";
import type { RoomList as RoomListState } from "../game/useRoomList.js";
import { OnlinePage } from "../App.js";
import { HomeView } from "./HomeScreen.js";
import { OutdatedScreen, WaitingScreen } from "./OnlineScreens.js";

const lobby: OnlineLobby = {
  status: "lobby",
  connected: true,
  comingBack: false,
  error: null,
  problem: null,
  server: "connected",
  dismissProblem: () => {},
  retry: () => {},
  create: async () => {},
  join: async () => {},
  watch: async () => {},
};
const list = (rooms: RoomListing[] | null, problem: string | null = null): RoomListState => ({ rooms, problem, refresh: async () => rooms ?? [] });
const open: RoomListing = { code: "ABCD", host: "Ann", players: 2, maxPlayers: 4, started: false };
const full: RoomListing = { code: "EFGH", host: "Bob", players: 3, maxPlayers: 3, started: false };
const started: RoomListing = { code: "JKLM", host: "Cal", players: 3, maxPlayers: 4, started: true };
const home = (props: Partial<Parameters<typeof HomeView>[0]> = {}) => renderToStaticMarkup(<HomeView lobby={lobby} list={list([])} {...props} />);
/** The words on each button and whether it is disabled. */
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs, text]) => ({ text: text!, disabled: /disabled/.test(attrs!) }));

describe("HomeView", () => {
  it("has a name box, Play, Create a room, and a way to join or watch with a code", () => {
    const html = home();
    expect(html).toContain("Your name");
    expect(buttons(html).map((b) => b.text)).toEqual(
      ["Play", "New room", "I have a code", "2", "3", "4", "5", "6", "Friends", "Anyone", "Create a room", "Join", "Watch"],
    );
    expect(html).toContain('href="/local"');
  });

  it("can't Watch without a code, and buttons wait while the server isn't connected", () => {
    expect(buttons(home()).find((b) => b.text === "Watch")!.disabled).toBe(true);
    const offline = buttons(home({ lobby: { ...lobby, connected: false } }));
    for (const text of ["Play", "Create a room", "Join", "Watch"]) expect(offline.find((b) => b.text === text)!.disabled).toBe(true);
  });

  it("has the rooms in the same dialog as Play, and a background screen readers skip", () => {
    const html = home({ list: list([open]) });
    const dialog = html.slice(html.indexOf('class="home__dialog"'), html.indexOf('href="/local"'));
    expect(dialog).toContain(">Play<");
    expect(dialog).toContain("Public rooms");
    expect(dialog).toContain("ABCD");
    expect(html).toContain('<div class="night" aria-hidden="true">');
    expect(html).toContain('<h1 aria-label="Tyvora">');
    expect(html).toContain('href="/how-to-play/"');
  });

  it("starts on a new private room for 4, with the form for a code out of reach", () => {
    const html = home();
    expect([...html.matchAll(/aria-pressed="true">([^<]*)</g)].map((m) => m[1])).toEqual(["New room", "4", "Friends"]);
    const [, first, second] = html.split("<form ");
    expect(first).toContain("Create a room");
    expect(first).not.toContain("front__way--off");
    expect(second).toContain("Room code");
    expect(second).toContain("front__way--off");
  });
});

describe("the public room list", () => {
  it("says it is looking before the first answer, and shows why a request failed", () => {
    expect(home({ list: list(null) })).toContain("Looking for rooms");
    expect(home({ list: list(null, "Couldn't get the list of rooms") })).toContain("Couldn&#x27;t get the list of rooms");
  });

  it("says when there are none", () => {
    expect(home({ list: list([]) })).toContain("No public rooms right now");
  });

  it("lists an open room with Join, a full one with a disabled Full, and a started one with only Watch", () => {
    const html = home({ list: list([open, full, started]) });
    const rows = html.split('<li class="home__room">').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("ABCD");
    expect(rows[0]).toContain("2 of 4 players");
    expect(buttons(rows[0]!).map((b) => [b.text, b.disabled])).toEqual([["Join", false], ["Watch", false]]);
    expect(buttons(rows[1]!).map((b) => [b.text, b.disabled])).toEqual([["Full", true], ["Watch", false]]);
    expect(rows[2]).toContain("in progress, 3 playing");
    expect(buttons(rows[2]!).map((b) => b.text)).toEqual(["Watch"]);
  });

  it("marks the seats taken and the seats left", () => {
    const row = home({ list: list([open]) }).split('<li class="home__room">')[1]!;
    expect(row.match(/class="home__pip home__pip--taken"/g)).toHaveLength(2);
    expect(row.match(/class="home__pip"/g)).toHaveLength(2);
  });
});

describe("the lobby pages have no board (it comes with the game)", () => {
  const room = {
    code: "ABCD",
    visibility: "public" as const,
    hostId: "a",
    maxPlayers: 4,
    settings: { startingCash: 1500, auctions: true, doubleRentOnFullSet: true, holidayPot: false, collectRentInJail: true, themeId: "general" },
    away: [],
    seats: [{ id: "a", name: "Ann", color: "#e53935" }],
  } as unknown as Room;
  const waiting = (me: string | null): OnlineWaiting => ({
    status: "waiting",
    room,
    me,
    error: null,
    chooseColor: async () => {},
    changeSettings: async () => {},
    start: async () => {},
    leave: () => {},
    chat: { messages: [], me: me ?? "", readOnly: me === null, send: async () => null, sendVoice: async () => null },
  });

  it("the home page", () => {
    expect(home()).not.toMatch(/class="[^"]*\bboard\b/);
  });

  it("the waiting room, for a player and for a watcher", () => {
    for (const me of ["a", null]) {
      const html = renderToStaticMarkup(<WaitingScreen waiting={waiting(me)} />);
      expect(html).toContain("ABCD");
      expect(html).not.toMatch(/class="[^"]*\bboard\b/);
    }
  });

  it("the waiting room has the invite link to copy, for everyone in it", () => {
    for (const me of ["a", null]) {
      const html = renderToStaticMarkup(<WaitingScreen waiting={waiting(me)} />);
      expect(html).toContain('value="/room/ABCD"');
      expect(buttons(html).map((b) => b.text)).toContain("Copy link");
    }
  });

  const show = (me: string | null, changes: Partial<Room> = {}) =>
    renderToStaticMarkup(<WaitingScreen waiting={{ ...waiting(me), room: { ...room, ...changes } as Room }} />);
  const bo = { id: "b", name: "Bo", color: PLAYER_COLORS[1]!.value };

  it("the waiting room looks the same whichever theme the host picks for the game", () => {
    for (const { id } of THEMES) {
      const game = { ...waiting("a"), room: { ...room, settings: { ...room.settings, themeId: id } } as Room };
      const html = renderToStaticMarkup(<OnlinePage game={game} code={null} />);
      expect(html.match(/swatch--coin/g)).toHaveLength(PLAYER_COLORS.length);
    }
  });

  it("names the pieces as the stage does, where they are shown as coins", () => {
    const html = renderToStaticMarkup(<OnlinePage game={{ ...waiting("a"), room: { ...room, seats: [...room.seats, bo] } as Room }} code={null} />);
    expect(html).toContain('aria-label="Cat (taken)"');
    expect(html).toContain('aria-label="Car"');
  });

  it("the waiting room offers a player their piece, with the ones others have shut", () => {
    const html = show("a", { seats: [...room.seats, bo] });
    expect(html).toContain("Your piece");
    expect(html).toContain(`aria-label="${PLAYER_COLORS[1]!.name} (taken)"`);
    expect(html).toContain(`aria-label="${PLAYER_COLORS[2]!.name}"`);
  });

  it("the waiting room offers a watcher no piece", () => {
    expect(show(null)).not.toContain("Your piece");
  });

  it("the stage stands each player's own piece on it, and an empty stand for each open seat", () => {
    const html = show("b", { seats: [{ ...bo, id: "a", name: "Ann", color: PLAYER_COLORS[0]!.value }, bo], away: ["a"] });
    const seats = html.split('<li class="stage__seat').slice(1);
    expect(seats).toHaveLength(4);
    expect(seats[0]).toContain('alt="The dog"');
    expect(seats[0]).toContain("host, connection lost");
    expect(seats[0]).toMatch(/^ stage__seat--away/);
    expect(seats[1]).toContain('alt="The cat"');
    expect(seats[1]).toContain(">you<");
    for (const seat of seats.slice(2)) expect(seat).toContain("Open seat");
  });

  it("the host starts the game once there are enough players; the others are told who they wait for", () => {
    const start = (html: string) => buttons(html).find((b) => /Start the game|Waiting for/.test(b.text));
    expect(start(show("a"))).toEqual({ text: "Waiting for 2 players", disabled: true });
    expect(start(show("a", { seats: [...room.seats, bo] }))).toEqual({ text: "Start the game", disabled: false });
    expect(start(show("b", { seats: [...room.seats, bo] }))).toBeUndefined();
    expect(show("b", { seats: [...room.seats, bo] })).toContain("Waiting for Ann to start the game");
    expect(show(null)).toContain("You are watching. The game shows here when Ann starts it.");
  });

  it("the waiting room shows the theme to everyone, and only the host can pick another", () => {
    expect(show("a")).toMatch(/<input[^>]*name="room-theme"[^>]*checked=""[^>]*value="general"|<input[^>]*name="room-theme"[^>]*value="general"[^>]*checked=""/);
    expect(show("a").match(/name="room-theme"/g)).toHaveLength(THEMES.length);
    for (const me of ["b", null]) {
      expect(show(me)).not.toContain('name="room-theme"');
      expect(show(me)).toContain("<strong>General</strong>");
    }
  });

  it("the waiting room shows the house rules to everyone, and only the host can change them", () => {
    const row = (html: string, label: string) => html.split(/class="rules__row/).find((part) => part.includes(`<span>${label}</span>`))!;
    const host = show("a");
    expect(row(host, "Starting cash")).toContain("<output>$1,500</output>");
    expect(row(host, "Auction a property nobody buys")).toContain('checked=""');
    expect(row(host, "Taxes and fees go to a pot on Holiday")).toContain('type="checkbox"');
    expect(row(host, "Taxes and fees go to a pot on Holiday")).not.toContain('checked=""');
    expect(host).not.toContain("Ann chooses these");
    for (const me of ["b", null]) {
      const html = show(me);
      expect(html).toContain("Ann chooses these");
      expect(html).not.toMatch(/type="checkbox"|class="stepper"/);
      expect(row(html, "Starting cash")).toContain("<strong>$1,500</strong>");
      expect(row(html, "Auction a property nobody buys")).toContain("<strong>On</strong>");
      expect(row(html, "Taxes and fees go to a pot on Holiday")).toContain("<strong>Off</strong>");
    }
  });

  it("the page about a new version", () => {
    expect(renderToStaticMarkup(<OutdatedScreen />)).not.toMatch(/class="[^"]*\bboard\b/);
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLAYER_COLORS, type Room, type RoomListing } from "@game/shared";
import type { OnlineLobby, OnlineWaiting } from "../game/useOnlineGame.js";
import type { RoomList as RoomListState } from "../game/useRoomList.js";
import { HomeView } from "./HomeScreen.js";
import { OutdatedScreen, WaitingScreen } from "./OnlineScreens.js";
import { RoomSettings } from "./RoomSettings.js";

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
    expect(buttons(html).map((b) => b.text)).toEqual(["Play", "Create a room", "Join", "Watch"]);
    expect(html).toContain('href="/local"');
  });

  it("can't Watch without a code, and buttons wait while the server isn't connected", () => {
    expect(buttons(home()).find((b) => b.text === "Watch")!.disabled).toBe(true);
    const offline = buttons(home({ lobby: { ...lobby, connected: false } }));
    expect(offline.every((b) => b.disabled)).toBe(true);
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
});

type Found = { type: unknown; props: { onChange: (event: unknown) => void; children?: unknown } };

/** Every element in a tree of plain elements (no components to run), to call their handlers. */
function elements(node: unknown): Found[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const element = node as Found;
  return [element, ...elements(element.props.children)];
}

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
    expect(home()).not.toContain("board");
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

  it("the waiting room offers a player their colour, with the colours others have shut", () => {
    const two = { ...room, seats: [...room.seats, { id: "b", name: "Bo", color: PLAYER_COLORS[1]!.value }] } as unknown as Room;
    const html = renderToStaticMarkup(<WaitingScreen waiting={{ ...waiting("a"), room: two }} />);
    expect(html).toContain("Your colour");
    expect(html).toContain(`aria-label="${PLAYER_COLORS[1]!.name} (taken)"`);
    expect(html).toContain(`aria-label="${PLAYER_COLORS[2]!.name}"`);
  });

  it("the waiting room shows the theme to everyone, and only the host can change it", () => {
    const shut = (me: string | null) => /<fieldset[^>]*class="themes"[^>]*disabled/.test(renderToStaticMarkup(<WaitingScreen waiting={waiting(me)} />));
    expect(shut("a")).toBe(false);
    for (const me of ["b", null]) expect(shut(me)).toBe(true);
  });

  it("the waiting room shows the house rules to everyone, and only the host can change them", () => {
    const shut = (me: string | null) => /<fieldset[^>]*class="room-settings"[^>]*disabled/.test(renderToStaticMarkup(<WaitingScreen waiting={waiting(me)} />));
    expect(shut("a")).toBe(false);
    for (const me of ["b", null]) expect(shut(me)).toBe(true);

    const html = renderToStaticMarkup(<WaitingScreen waiting={waiting(null)} />);
    expect(html).toContain("House rules");
    expect(html).toContain("The host chooses these.");
    expect(html).toMatch(/<option value="1500" selected="">\$1,500<\/option>/);
    expect(html).toMatch(/checked=""\/>Auction a property nobody buys/);
    expect(html).not.toMatch(/checked=""\/>Taxes and fees go to a pot on Holiday/);
  });

  it("the house rules send each change, and offer no size below the seats taken", () => {
    const changes: object[] = [];
    const three = { ...room, seats: ["a", "b", "c"].map((id) => ({ id, name: id, color: "" })) } as unknown as Room;
    const tree = RoomSettings({ room: three, canChange: true, onChange: (change) => changes.push(change) });
    const found = elements(tree);
    const [cash, size] = found.filter((e) => e.type === "select");
    cash!.props.onChange({ target: { value: "2000" } });
    size!.props.onChange({ target: { value: "5" } });
    found.find((e) => e.type === "input")!.props.onChange({ target: { checked: false } });
    expect(changes).toEqual([{ startingCash: 2000 }, { maxPlayers: 5 }, { auctions: false }]);
    expect(renderToStaticMarkup(tree)).not.toMatch(/<option value="2">/);
  });

  it("the waiting room offers a watcher no colour", () => {
    expect(renderToStaticMarkup(<WaitingScreen waiting={waiting(null)} />)).not.toContain("Your colour");
  });

  it("the page about a new version", () => {
    expect(renderToStaticMarkup(<OutdatedScreen />)).not.toMatch(/class="[^"]*\bboard\b/);
  });
});

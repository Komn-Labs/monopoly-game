import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OFFERED_THEMES, PLAYER_COLORS, THEMES, type Room, type RoomListing } from "@game/shared";
import type { OnlineLobby, OnlineWaiting } from "../game/useOnlineGame.js";
import type { RoomList as RoomListState } from "../game/useRoomList.js";
import { OnlinePage } from "../App.js";
import { GAME_NAME } from "../name.js";
import { HomeView, type HomePart } from "./HomeScreen.js";
import { HOME_LOGO } from "./lobbyArt.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { OutdatedScreen, WaitingScreen } from "./OnlineScreens.js";
import { THEME_PLACES } from "./RoomTheme.js";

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
const list = (rooms: RoomListing[] | null, problem: string | null = null): RoomListState => ({ rooms, problem, refresh: async () => rooms ?? [] });
const open: RoomListing = { code: "ABCD", host: "Ann", players: 2, bots: 0, maxPlayers: 4, started: false, themeId: "city" };
const full: RoomListing = { code: "EFGH", host: "Bob", players: 3, bots: 0, maxPlayers: 3, started: false, themeId: "city" };
const started: RoomListing = { code: "JKLM", host: "Cal", players: 3, bots: 0, maxPlayers: 4, started: true, themeId: "city" };
const home = (props: Partial<Parameters<typeof HomeView>[0]> = {}) => renderToStaticMarkup(<HomeView lobby={lobby} list={list([])} {...props} />);
/** The words on each button (without its icon) and whether it is disabled. */
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs, text]) => ({ text: text!.replace(/<[^>]+>/g, ""), disabled: /disabled/.test(attrs!) }));

const opened = (part: HomePart, props: Partial<Parameters<typeof HomeView>[0]> = {}) => home({ opened: part, ...props });
const button = (html: string, text: string) => buttons(html).find((b) => b.text === text);
const offline: OnlineLobby = { ...lobby, connected: false, server: "offline" };

describe("HomeView", () => {
  it("has a name box, Quick Play, and a way to a new room, a code, the public rooms, how to play and one screen", () => {
    const html = home();
    expect(html).toContain("Your name");
    expect(buttons(html).map((b) => b.text)).toEqual(["How to play", "Quick Play", "Create Room", "Join by Code", "Browse public rooms"]);
    expect(html).toContain('href="/local"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it("has the game's name as its heading: the drawn title only while it says that name", () => {
    expect(HOME_LOGO.says).toBe(GAME_NAME);
    expect(home()).toMatch(new RegExp(`<h1 class="home__logo"><img [^>]*alt="${GAME_NAME}"`));
  });

  it("has a background that screen readers skip, with nothing in it to press", () => {
    const html = home();
    const scene = html.slice(html.indexOf('<div class="home__scene" aria-hidden="true">'), html.indexOf('<div class="home__page">'));
    expect(scene).toContain("home__hero--left");
    expect(scene).not.toMatch(/<button|<a |<input/);
  });

  it("opens one part at a time, in the place of Quick Play, with its way back", () => {
    const backs = { create: "", code: "", rooms: "Back", how: "Got it" };
    for (const part of ["create", "code", "rooms", "how"] as const) {
      const html = opened(part);
      expect(button(html, "Quick Play")).toBeUndefined();
      expect(button(html, backs[part])).toEqual({ text: backs[part], disabled: false });
      expect(html).toContain("home home--open");
      // The keyboard goes to this when it opens (or to the first choice that is on).
      expect(html).toMatch(part === "create" ? /home__choice.*aria-pressed="true"/s : /data-first="true"/);
    }
    expect(home()).not.toContain("home--open");
  });

  it("starts a new room as a private one for 4", () => {
    const html = opened("create");
    expect([...html.matchAll(/aria-pressed="true">([^<]*)</g)].map((m) => m[1])).toEqual(["4", "Friends"]);
    expect(buttons(html).map((b) => b.text)).toEqual(["How to play", "2", "3", "4", "5", "6", "Friends", "Anyone", "", "Create Room"]);
    expect(html).toContain("Your name");
  });

  it("can't join or watch without a code", () => {
    const html = opened("code");
    expect(html).toContain("Room code");
    for (const text of ["Join", "Just watch"]) expect(button(html, text)!.disabled).toBe(true);
  });

  it("says how to play in four lines, without asking for a name", () => {
    const html = opened("how");
    expect(html.match(/<li>/g)).toHaveLength(4);
    expect(html).not.toContain("<input");
  });

  it("without the server, what needs it waits; what only opens a part doesn't", () => {
    for (const server of ["connecting", "offline"] as const) {
      const waits = { lobby: { ...lobby, connected: false, server } };
      expect(button(home(waits), "Quick Play")!.disabled).toBe(true);
      expect(button(opened("create", waits), "Create Room")!.disabled).toBe(true);
      for (const text of ["Create Room", "Join by Code", "Browse public rooms", "How to play"]) expect(button(home(waits), text)!.disabled).toBe(false);
    }
  });

  it("keeps Quick Play red for the moment it takes to connect, and makes it grey only when that lasts", () => {
    const soon = (server: OnlineLobby["server"]) => home({ lobby: { ...lobby, connected: false, server } }).includes("home__red--soon");
    expect(soon("connecting")).toBe(true);
    expect(soon("offline")).toBe(false);
    expect(soon("waking")).toBe(false);
  });

  it("offline, says so at once above the name (once), and the one-screen link stays", () => {
    const html = home({ lobby: offline });
    expect(html.match(/You&#x27;re offline\./g)).toHaveLength(1);
    expect(html.indexOf("You&#x27;re offline.")).toBeLessThan(html.indexOf("Your name"));
    expect(html).not.toContain("waking up");
    // The note and the corner both lead to the one-screen game.
    expect(html.match(/href="\/local"/g)).toHaveLength(2);
  });

  it("while the server only wakes (the device is online), says it is waking up, in the place of what can't be used yet", () => {
    const html = home({ lobby: { ...lobby, connected: false, server: "waking" } });
    expect(html).toContain("Waking up the game server");
    expect(html).not.toContain("offline");
    expect(button(html, "Quick Play")!.disabled).toBe(true);
    for (const text of ["Create Room", "Join by Code", "Browse public rooms"]) expect(button(html, text)).toBeUndefined();
  });

  it("says why something was refused, over the part that is open", () => {
    const html = opened("code", { lobby: { ...lobby, error: "There is no room with that code" } });
    expect(html).toMatch(/role="alert">There is no room with that code</);
  });
});

describe("the public room list", () => {
  const rooms = (rooms: RoomListing[] | null, problem: string | null = null, at: OnlineLobby = lobby) => opened("rooms", { list: list(rooms, problem), lobby: at });

  it("says it is looking before the first answer, and shows why a request failed", () => {
    expect(rooms(null)).toContain("Looking for rooms");
    expect(rooms(null, "Couldn't get the list of rooms")).toContain("Couldn&#x27;t get the list of rooms");
    expect(rooms([open], "Couldn't get the list of rooms")).toMatch(/Couldn&#x27;t get the list of rooms.*ABCD/s);
  });

  it("says when there are none", () => {
    expect(rooms([])).toContain("No public rooms right now");
  });

  it("without internet, says that and not that there are none or that it is looking", () => {
    for (const known of [null, []]) {
      const html = rooms(known, null, offline);
      expect(html).toContain("Public rooms need the internet.");
      expect(html).not.toMatch(/Looking for rooms|No public rooms/);
    }
    const html = rooms([open], null, offline);
    expect(html).toContain("ABCD");
    expect(button(html, "Join")!.disabled).toBe(true);
  });

  it("has one button for each room: Join where a person can sit, Watch where it is full or has started", () => {
    const bots: RoomListing = { ...full, code: "MNPQ", bots: 1 };
    const rows = rooms([open, bots, full, started]).split('<li class="home__room">').slice(1);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toContain("ABCD");
    expect(rows[0]).toContain("2 of 4 players");
    expect(rows[1]).toContain("2 players + 1 bot");
    expect(rows[3]).toContain("in progress, 3 playing");
    expect(rows.map((row) => buttons(row)[0]!.text)).toEqual(["Join", "Join", "Watch", "Watch"]);
  });

  it("says which board each room plays on, but not one this page has never heard of", () => {
    const rows = (shown: RoomListing[]) => rooms(shown).split('<li class="home__room">').slice(1);
    for (const { id, name } of THEMES) {
      for (const row of rows([{ ...open, themeId: id }, { ...started, themeId: id }])) expect(row).toContain(`>${name} board</small>`);
    }
    // A page kept in a phone can be older than the server, or newer.
    for (const themeId of ["not-yet", undefined]) expect(rows([{ ...open, themeId } as RoomListing])[0]).not.toContain("home__theme");
  });

  it("marks the seats taken and the seats left", () => {
    const row = rooms([open]).split('<li class="home__room">')[1]!;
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
    settings: { startingCash: 1500, auctions: true, doubleRentOnFullSet: true, holidayPot: false, collectRentInJail: true, themeId: "city" },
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
    addBot: async () => {},
    removeBot: async () => {},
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

  it("the waiting room has the invite link to copy, for everyone in it, and on each open seat", () => {
    for (const me of ["a", null]) {
      const html = renderToStaticMarkup(<WaitingScreen waiting={waiting(me)} />);
      const texts = buttons(html).map((b) => b.text);
      expect(texts).toContain("Copy invite link");
      // Ann is alone in a room for 4: three open seats.
      expect(texts.filter((text) => text === "Invite")).toHaveLength(3);
      expect(html).toContain('title="/room/ABCD"');
    }
  });

  const show = (me: string | null, changes: Partial<Room> = {}) =>
    renderToStaticMarkup(<WaitingScreen waiting={{ ...waiting(me), room: { ...room, ...changes } as Room }} />);
  const bo = { id: "b", name: "Bo", color: PLAYER_COLORS[1]!.value };

  it("the waiting room shows the board of the theme the host picks, in 3D", () => {
    for (const { id, name } of THEMES) {
      const game = { ...waiting("a"), room: { ...room, settings: { ...room.settings, themeId: id } } as Room };
      const html = renderToStaticMarkup(<OnlinePage game={game} code={null} />);
      expect(html).toContain(`class="room__board" src="${LOOKS[id].room.board}" alt="The board you will play on: ${name}"`);
      expect(html).toContain(`data-picked="${id}"`);
      expect(html.match(/swatch--coin/g)).toHaveLength(PLAYER_COLORS.length);
    }
  });

  it("names the pieces as the stage does, where they are shown as coins", () => {
    const html = renderToStaticMarkup(<OnlinePage game={{ ...waiting("a"), room: { ...room, seats: [...room.seats, bo] } as Room }} code={null} />);
    expect(html).toContain('aria-label="Cat (taken)"');
    expect(html).toContain('aria-label="Car"');
  });

  it("stands and offers the pieces of the theme the host picks", () => {
    const html = renderToStaticMarkup(<OnlinePage game={{ ...waiting("a"), room: { ...room, settings: { ...room.settings, themeId: "lastEncore" } } as Room }} code={null} />);
    expect(html).toContain('aria-label="The drum kit"');
    expect(html).toContain('aria-label="Tour bus"');
    expect(html).not.toMatch(/aria-label="(The cat|Car)"/);
  });

  it("the waiting room offers a player their piece, with the ones others have shut and who has them", () => {
    const html = show("a", { seats: [...room.seats, bo] });
    expect(html).toContain("Your piece");
    expect(html).toContain('aria-label="Car"');
    expect(html).toMatch(/aria-label="Cat \(taken\)"[^]*?class="swatch__owner"[^>]*>Bo</);
  });

  it("the waiting room offers a watcher no piece", () => {
    expect(show(null)).not.toContain("Your piece");
  });

  it("the stage stands each player's own piece on its stand, and a gold ring for each open seat", () => {
    const html = show("b", { seats: [{ ...bo, id: "a", name: "Ann", color: PLAYER_COLORS[0]!.value }, bo], away: ["a"] });
    const seats = html.split('<li class="stage__seat').slice(1);
    expect(seats).toHaveLength(4);
    expect(seats[0]).toContain('aria-label="The dog"');
    expect(seats[0]).toContain("Host · connection lost");
    expect(seats[0]).toMatch(/^ stage__seat--away/);
    expect(seats[1]).toContain('aria-label="The cat"');
    expect(seats[1]).toContain(">You<");
    for (const seat of seats.slice(2)) {
      expect(seat).toContain("Open seat");
      expect(seat).toContain("stage__ring");
    }
  });

  it("the host starts the game once there are enough players; the others are told who they wait for", () => {
    const start = (html: string) => buttons(html).find((b) => /Start game|Waiting for/.test(b.text));
    expect(start(show("a"))).toEqual({ text: "Waiting for 2 players", disabled: true });
    expect(start(show("a", { seats: [...room.seats, bo] }))).toEqual({ text: "Start game", disabled: false });
    expect(start(show("b", { seats: [...room.seats, bo] }))).toBeUndefined();
    expect(show("b", { seats: [...room.seats, bo] })).toContain("Waiting for Ann to start the game");
    expect(show(null)).toContain("You are watching. The game shows here when Ann starts it.");
  });

  it("the waiting room shows the theme to everyone, and only the host can pick another", () => {
    expect(show("a")).toMatch(/<input[^>]*name="room-theme"[^>]*checked=""[^>]*value="city"|<input[^>]*name="room-theme"[^>]*value="city"[^>]*checked=""/);
    expect(show("a").match(/name="room-theme"/g)).toHaveLength(OFFERED_THEMES.length);
    for (const me of ["b", null]) {
      expect(show(me)).not.toContain('name="room-theme"');
      expect(show(me)).toContain("<strong>Model city</strong>");
    }
  });

  it("the theme row keeps places for themes still to come, locked", () => {
    const html = show("a");
    expect(html.match(/class="room-theme__soon"/g) ?? []).toHaveLength(Math.max(0, THEME_PLACES - OFFERED_THEMES.length));
    expect(html).toContain(LOOKS.city.room.button);
  });

  it("the waiting room shows the house rules to everyone, with short names, and only the host can change them", () => {
    const row = (html: string, name: string) => html.split(/class="rules__row/).find((part) => part.includes(`<span>${name}</span>`))!;
    const host = show("a");
    expect(row(host, "Starting cash")).toContain("<output>$1,500</output>");
    expect(row(host, "Auctions")).toContain('checked=""');
    expect(row(host, "Auctions")).toContain('title="Auction a property nobody buys"');
    expect(row(host, "Holiday pot")).toContain('type="checkbox"');
    expect(row(host, "Holiday pot")).not.toContain('checked=""');
    expect(host).not.toContain("Ann chooses these");
    for (const me of ["b", null]) {
      const html = show(me);
      expect(html).toContain("Ann chooses these");
      expect(html).not.toMatch(/type="checkbox"|class="stepper"/);
      expect(row(html, "Starting cash")).toContain("<strong>$1,500</strong>");
      expect(row(html, "Auctions")).toContain("<strong>On</strong>");
      expect(row(html, "Holiday pot")).toContain("<strong>Off</strong>");
    }
  });

  describe("on a phone", () => {
    const phone = (me: string | null, changes: Partial<Room> = {}, messages: OnlineWaiting["chat"]["messages"] = []) => {
      const game = waiting(me);
      return renderToStaticMarkup(<WaitingScreen phone waiting={{ ...game, room: { ...room, ...changes } as Room, chat: { ...game.chat, messages } }} />);
    };
    const rows = (html: string) => [...html.matchAll(/class="room__row[ "]/g)].length;

    it("is one screen: the board and players, then a row each for the theme, your piece, the rules and the chat", () => {
      const html = phone("a", { seats: [...room.seats, bo] });
      expect(html).toContain("room--phone");
      expect(html).toContain("room__board");
      expect(html).not.toContain("room__side");
      expect(rows(html)).toBe(4);
      expect(html).toContain("$1,500 · 4 players · 3 of 4 on");
      expect(buttons(html).map((b) => b.text)).toContain("Invite");
    });

    it("a watcher has no piece row", () => {
      expect(rows(phone(null))).toBe(3);
    });

    it("the chat row shows the newest message, and how many messages others have sent", () => {
      const said = (id: number, from: string, text: string) => ({ id, from, name: from === "b" ? "Bo" : "Ann", text, at: id });
      const html = phone("a", { seats: [...room.seats, bo] }, [said(1, "b", "Hi"), said(2, "a", "Hello"), said(3, "b", "Ready?")]);
      expect(html).toContain("Bo: Ready?");
      expect(html).toContain('<span class="room__badge">2</span>');
    });
  });

  describe("on a narrow computer", () => {
    const said = (id: number, from: string, text: string) => ({ id, from, name: from === "b" ? "Bo" : "Ann", text, at: id });
    const narrow = (messages: OnlineWaiting["chat"]["messages"], isNarrow = true) => {
      const game = waiting("a");
      return renderToStaticMarkup(<WaitingScreen narrow={isNarrow} phone={false} waiting={{ ...game, room: { ...room, seats: [...room.seats, bo] } as Room, chat: { ...game.chat, messages } }} />);
    };

    it("has no chat column: a Chat button in the top bar opens it, counting what others have said", () => {
      const html = narrow([said(1, "b", "Hi"), said(2, "a", "Hello"), said(3, "b", "Ready?")]);
      expect(html).not.toContain("room__chat\"");
      expect(html).toContain("room__side");
      expect(html).toContain('aria-label="Room chat, 2 new"');
      expect(html).toMatch(/<span class="room__badge" aria-hidden="true">2<\/span>/);
    });

    it("a wide computer shows the chat beside the board, with no button and no count", () => {
      const html = narrow([said(1, "b", "Hi")], false);
      expect(html).toContain('class="room-card room__chat"');
      expect(html).not.toContain("room__chat-open");
      expect(html).not.toContain("room__badge");
    });
  });

  it("the page about a new version", () => {
    expect(renderToStaticMarkup(<OutdatedScreen />)).not.toMatch(/class="[^"]*\bboard\b/);
  });
});

describe("HomeView: a seat from a closed tab", () => {
  const seat = { code: "KXBWQZ", name: "Ann", started: true, themeId: "city" };
  it("offers to go back to the game, naming the room and the player", () => {
    const html = home({ lobby: { ...lobby, resumable: seat } });
    expect(html).toContain("Your game is still going.");
    expect(html).toContain("You were Ann in room");
    expect(html).toContain("KXBWQZ");
    expect(buttons(html).map((b) => b.text)).toEqual(expect.arrayContaining(["Go back to your game", "No thanks"]));
  });

  it("says a room that hasn't started is waiting", () => {
    expect(home({ lobby: { ...lobby, resumable: { ...seat, started: false } } })).toContain("Your room is still waiting.");
  });

  it("offers nothing when there is no seat, or while the tab is already getting back to one", () => {
    expect(home()).not.toContain("Go back to your game");
    expect(home({ lobby: { ...lobby, resumable: seat, comingBack: true } })).not.toContain("Go back to your game");
  });

  it("can't be pressed without a connection", () => {
    const html = home({ lobby: { ...lobby, resumable: seat, connected: false } });
    expect(buttons(html).find((b) => b.text === "Go back to your game")?.disabled).toBe(true);
  });
});


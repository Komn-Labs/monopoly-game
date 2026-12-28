/**
 * The home page (step 7.2; as it is now, 11.11): a nickname and one large button, Quick Play. A new room, a code to join or
 * watch with, the public rooms and how to play each open in the same place, as tall as what was there, and go back to it with
 * their own button, Escape or the phone's Back. Opened at `/`; a room's invite link (`/room/CODE`) opens the invite page
 * instead (`InviteScreen.tsx`). It fills one screen and doesn't scroll: a long list of rooms scrolls inside its own frame.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { MAX_PLAYERS, MIN_PLAYERS, type RoomListing, type RoomVisibility } from "@game/shared";
import { HomeFrame, HomeNotes, Icon, NameBox } from "./HomeFrame.js";
import { Segments } from "./Segments.js";
import { ServerNote } from "./ErrorScreens.js";
import { describeListing, hasRoomForPerson, listedTheme, pickRoomToJoin } from "../game/rooms.js";
import { BotMark } from "../game/BotMark.js";
import { useBackToClose } from "../game/useBackToClose.js";
import { useNickname } from "../game/useNickname.js";
import { useRoomList, type RoomList as RoomListState } from "../game/useRoomList.js";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { LOCAL, followLink } from "../route.js";

/** What is open under the title. */
export type HomePart = "play" | "create" | "code" | "rooms" | "how";

const SIZES = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ value: MIN_PLAYERS + i, label: String(MIN_PLAYERS + i) }));

/** A private room is only for friends with its code; a public one is listed for anyone. */
const DOORS: readonly { value: RoomVisibility; label: string }[] = [
  { value: "private", label: "Friends" },
  { value: "public", label: "Anyone" },
];

/** The whole game in four lines. */
const STEPS = [
  ["Roll", "the dice and move around the board."],
  ["Buy", "the places you land on. Others pay you rent."],
  ["Trade", "to complete a colour, then build on it."],
  ["Win", "by being the last one with money."],
] as const;

export function HomeScreen({ lobby }: { lobby: OnlineLobby }) {
  const list = useRoomList(lobby.connected && !lobby.comingBack);
  return <HomeView lobby={lobby} list={list} />;
}

/** The home page with its room list given, and what is open on it (so it can be shown without a server). */
export function HomeView({ lobby, list, opened = "play" }: { lobby: OnlineLobby; list: RoomListState; opened?: HomePart }) {
  const [name, setName] = useNickname();
  const [code, setCode] = useState("");
  const [part, setPart] = useState<HomePart>(opened);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [visibility, setVisibility] = useState<RoomVisibility>("private");
  const [sending, setSending] = useState(false);
  const page = useRef<HTMLElement>(null);

  const send = (request: () => Promise<void>) => async (event?: FormEvent) => {
    event?.preventDefault();
    setSending(true);
    try {
      await request();
    } finally {
      setSending(false);
    }
  };
  const disabled = sending || !lobby.connected || lobby.comingBack;
  /** Only for a moment: the button keeps its colour, so the page doesn't blink each time it opens. */
  const soon = sending || lobby.server === "connecting";

  /** Quick play: the first public room taking players, or a new public room if there is none. */
  const quickPlay = send(async () => {
    // Asked before looking for a room, which could be full by the time they answer.
    if (lobby.mayPlay && !(await lobby.mayPlay())) return;
    const open = pickRoomToJoin(await list.refresh());
    if (open) await lobby.join(open.code, name);
    else await lobby.create(name, 4, "public");
  });

  const back = () => setPart("play");
  useBackToClose(back, part !== "play");
  useEffect(() => {
    if (part === "play") return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && back();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [part]);

  // The keyboard goes along: into what opens, and back to the button that opened it.
  const before = useRef(part);
  useEffect(() => {
    const was = before.current;
    before.current = part;
    if (was === part) return;
    page.current?.querySelector<HTMLElement>(part === "play" ? `[data-opens="${was}"]` : "[data-first], .home__choice button[aria-pressed=true]")?.focus({ preventScroll: true });
  }, [part]);

  const opens = (what: HomePart) => ({ type: "button" as const, "data-opens": what, onClick: () => setPart(what) });
  const backButton = (
    <button type="button" className="plate home__back" aria-label="Back" onClick={back}>
      <Icon name="back" />
    </button>
  );

  return (
    <HomeFrame
      page={page}
      open={part !== "play"}
      install
      corner={
        <>
          {/* Opened inside the page, so it works with no internet too. */}
          <a className="home__local" href={LOCAL} onClick={(event) => followLink(event, LOCAL)}>
            <Icon name="screen" />
            <span>Play on one screen</span>
          </a>
          <button className="home__how" {...opens("how")}>
            <Icon name="help" />
            <span>How to play</span>
          </button>
        </>
      }
    >
      <HomeNotes lobby={lobby} />

      {part !== "how" && <NameBox name={name} onName={setName} />}

      {part === "play" && (
        <div className="home__part">
          <button type="button" className={`plate home__red home__play ${soon ? "home__red--soon" : ""}`} disabled={disabled} aria-describedby="quick-play" onClick={() => void quickPlay()}>
            <Icon name="play" />
            Quick Play
          </button>
          <span id="quick-play" className="home__unseen">
            Joins a public room that is waiting for players, or opens one.
          </span>
          {/* While the server wakes up, what it says stands here: none of these could do anything yet. */}
          {lobby.server !== "waking" && (
            <>
              <div className="home__pair">
                <button className="plate home__quiet" {...opens("create")}>
                  <Icon name="plus" />
                  Create Room
                </button>
                <button className="plate home__quiet" {...opens("code")}>
                  <Icon name="key" />
                  Join by Code
                </button>
              </div>
              <button className="home__link" {...opens("rooms")}>
                Browse public rooms
              </button>
            </>
          )}
        </div>
      )}

      {part === "create" && (
        <form className="home__part" aria-label="Create a room" onSubmit={(event) => void send(() => lobby.create(name, maxPlayers, visibility))(event)}>
          <Choice label="Players">
            <Segments label="Players" options={SIZES} value={maxPlayers} onPick={setMaxPlayers} />
          </Choice>
          <Choice label="Open to">
            <Segments label="Open to" options={DOORS} value={visibility} onPick={setVisibility} />
          </Choice>
          <div className="home__go">
            {backButton}
            <button type="submit" className={`plate home__red home__create ${soon ? "home__red--soon" : ""}`} disabled={disabled}>
              Create Room
            </button>
          </div>
        </form>
      )}

      {part === "code" && (
        <form className="home__part" aria-label="Join by code" onSubmit={(event) => void send(() => lobby.join(code, name))(event)}>
          <label className="plate home__name home__name--code">
            <span className="home__unseen">Room code</span>
            <input
              className="home__code"
              data-first
              value={code}
              maxLength={8}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="Room code"
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <div className="home__go">
            {backButton}
            <button type="submit" className="plate home__red home__join" disabled={disabled || code.trim() === ""}>
              Join
            </button>
          </div>
          <button type="button" className="plate home__quiet home__watch" disabled={disabled || code.trim() === ""} onClick={() => void send(() => lobby.watch(code))()}>
            <Icon name="eye" />
            Just watch
          </button>
        </form>
      )}

      {part === "rooms" && (
        <div className="home__part">
          <RoomList
            rooms={list.rooms}
            problem={list.problem}
            disabled={disabled}
            offline={lobby.server === "offline"}
            onJoin={(room) => void send(() => lobby.join(room.code, name))()}
            onWatch={(room) => void send(() => lobby.watch(room.code))()}
          />
          <button type="button" className="plate home__quiet" onClick={back}>
            <Icon name="back" />
            Back
          </button>
        </div>
      )}

      {part === "how" && (
        <section className="home__part" aria-label="How to play">
          <ol className="home__steps">
            {STEPS.map(([word, rest]) => (
              <li key={word}>
                <strong>{word}</strong> {rest}
              </li>
            ))}
          </ol>
          <button type="button" className="plate home__red" data-first onClick={back}>
            Got it
          </button>
        </section>
      )}

      {/* Always here, so that it knows how long the wait has been. */}
      <div className="home__server">
        <ServerNote server={lobby.server} />
      </div>
    </HomeFrame>
  );
}

/** Something to choose, with its name before it (the row of buttons says the name to a screen reader itself). */
function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="home__choice">
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

/** The public rooms: Join where a seat is free, Watch where none is or the game has started. */
export function RoomList({
  rooms,
  problem,
  disabled,
  offline,
  onJoin,
  onWatch,
}: {
  rooms: readonly RoomListing[] | null;
  problem: string | null;
  disabled: boolean;
  offline: boolean;
  onJoin: (room: RoomListing) => void;
  onWatch: (room: RoomListing) => void;
}) {
  return (
    <section className="home__rooms" aria-label="Public rooms" tabIndex={-1} data-first>
      {offline && !rooms?.length ? (
        <p className="home__empty">Public rooms need the internet.</p>
      ) : rooms === null ? (
        <p className="home__empty">{problem ?? "Looking for rooms…"}</p>
      ) : rooms.length === 0 ? (
        <p className="home__empty">{problem ?? "No public rooms right now. Quick Play opens one."}</p>
      ) : (
        <>
          {problem && <p className="home__empty">{problem}</p>}
          <ul>
            {rooms.map((room) => {
              const free = !room.started && hasRoomForPerson(room);
              const theme = listedTheme(room);
              return (
                <li key={room.code} className="home__room">
                  <span className="home__host">
                    <strong>{room.host}</strong>
                    <small>
                      <span className="room-code">{room.code}</span> · {describeListing(room)}
                      {room.bots > 0 && <BotMark />}
                    </small>
                    {theme && <small className="home__theme">{theme} board</small>}
                  </span>
                  <span className="home__pips" aria-hidden>
                    {Array.from({ length: room.maxPlayers }, (_, i) => (
                      <i key={i} className={i < room.players ? "home__pip home__pip--taken" : "home__pip"} />
                    ))}
                  </span>
                  <button type="button" className={`plate home__enter ${free ? "" : "home__enter--watch"}`} disabled={disabled} onClick={() => (free ? onJoin : onWatch)(room)}>
                    {free ? "Join" : "Watch"}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

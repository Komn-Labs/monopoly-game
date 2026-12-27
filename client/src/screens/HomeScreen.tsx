/**
 * The home page (step 7.2): a nickname, quick play, a new room, a code to
 * join or watch, and the public rooms to join or watch. Opened at `/`; a
 * room's invite link (`/room/CODE`) opens the invite page instead
 * (`InviteScreen.tsx`). It fills one screen and never scrolls: everything is in
 * one dialog in the middle, and a long list of rooms scrolls inside it.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import { MAX_NAME_LENGTH, MAX_PLAYERS, MIN_PLAYERS, type RoomListing, type RoomVisibility } from "@game/shared";
import { NightStreet } from "./NightStreet.js";
import { Segments } from "./Segments.js";
import { ConnectivityNote, FormError, ServerNote } from "./ErrorScreens.js";
import { describeListing, hasRoomForPerson, pickRoomToJoin } from "../game/rooms.js";
import { BotMark } from "../game/BotMark.js";
import { useNickname } from "../game/useNickname.js";
import { useRoomList, type RoomList as RoomListState } from "../game/useRoomList.js";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { LOCAL, followLink, readRoomCode } from "../route.js";
import { LegalLinks } from "./LegalPage.js";
import { ResumeOffer } from "./ResumeOffer.js";
import { GAME_NAME } from "../name.js";

/** The two ways to play with friends. */
const WAYS = [
  { value: "new", label: "New room" },
  { value: "code", label: "I have a code" },
] as const;
type Way = (typeof WAYS)[number]["value"];

const SIZES = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ value: MIN_PLAYERS + i, label: String(MIN_PLAYERS + i) }));

/** A private room is only for friends with its code; a public one is listed for anyone. */
const DOORS: readonly { value: RoomVisibility; label: string }[] = [
  { value: "private", label: "Friends" },
  { value: "public", label: "Anyone" },
];

/** The letter of the sign that fails now and then: the last but one. */
const FAILING = GAME_NAME.length - 2;

export function HomeScreen({ lobby }: { lobby: OnlineLobby }) {
  const list = useRoomList(lobby.connected && !lobby.comingBack);
  return <HomeView lobby={lobby} list={list} />;
}

/** The home page with its room list given (so it can be shown without a server). */
export function HomeView({ lobby, list }: { lobby: OnlineLobby; list: RoomListState }) {
  const [name, setName] = useNickname();
  const [code, setCode] = useState("");
  const [way, setWay] = useState<Way>("new");
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [visibility, setVisibility] = useState<RoomVisibility>("private");
  const [sending, setSending] = useState(false);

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

  /** Quick play: the first public room taking players, or a new public room if there is none. */
  const quickPlay = send(async () => {
    // Asked before looking for a room, which could be full by the time they answer.
    if (lobby.mayPlay && !(await lobby.mayPlay())) return;
    const open = pickRoomToJoin(await list.refresh());
    if (open) await lobby.join(open.code, name);
    else await lobby.create(name, 4, "public");
  });

  return (
    <main className="front front--night">
      <NightStreet />
      <header className="home__title">
        {/* One letter of the sign is failing; screen readers hear the name whole. */}
        <h1 aria-label={GAME_NAME}>
          {GAME_NAME.slice(0, FAILING)}
          <span className="home__failing">{GAME_NAME[FAILING]}</span>
          {GAME_NAME.slice(FAILING + 1)}
        </h1>
        <p>Roll, buy and trade with {MIN_PLAYERS} to {MAX_PLAYERS} players.</p>
      </header>

      <div className="home__dialog">
        <div className="home__start">
          {lobby.comingBack && <p className="front__note">Getting back to your game…</p>}
          {/* First thing on the page, so a phone shows why the buttons wait without scrolling. */}
          <ConnectivityNote server={lobby.server} />
          <ResumeOffer lobby={lobby} />
          <label className="field">
            Your name
            <input value={name} maxLength={MAX_NAME_LENGTH} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="button" className="big-button home__play" disabled={disabled} onClick={() => void quickPlay()}>
            Play
          </button>
          <p className="front__note">Joins a public room that is waiting for players, or opens one.</p>

          <p className="front__or">or play with friends</p>
          <Segments label="Play with friends" options={WAYS} value={way} onPick={setWay} />
          {/* Both forms keep their place, so the page doesn't jump; the one not chosen can't be seen or reached. */}
          <div className="front__ways">
            <form
              className={`front__way ${way === "new" ? "" : "front__way--off"}`}
              onSubmit={(event) => void send(() => lobby.create(name, maxPlayers, visibility))(event)}
            >
              <div className="front__choices">
                <div>
                  <span className="field__label">Players</span>
                  <Segments label="Players" options={SIZES} value={maxPlayers} onPick={setMaxPlayers} />
                </div>
                <div>
                  <span className="field__label">Who can join</span>
                  <Segments label="Who can join" options={DOORS} value={visibility} onPick={setVisibility} />
                </div>
              </div>
              <button type="submit" className="dark-button" disabled={disabled}>
                Create a room
              </button>
            </form>
            <form className={`front__way ${way === "code" ? "" : "front__way--off"}`} onSubmit={(event) => void send(() => lobby.join(code, name))(event)}>
              <label className="field">
                Room code
                <input
                  className="home__code"
                  value={code}
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  onChange={(e) => setCode(readRoomCode(e.target.value))}
                />
              </label>
              <div className="front__pair">
                <button type="submit" className="dark-button" disabled={disabled}>
                  Join
                </button>
                <button type="button" className="line-button" disabled={disabled || code.trim() === ""} onClick={() => void send(() => lobby.watch(code))()}>
                  Watch
                </button>
              </div>
            </form>
          </div>

          <FormError error={lobby.error} />
          <LegalLinks install />
        </div>

        <RoomList
          rooms={list.rooms}
          problem={list.problem}
          disabled={disabled}
          waiting={lobby.server !== "connected"}
          note={<ServerNote server={lobby.server} />}
          onJoin={(room) => void send(() => lobby.join(room.code, name))()}
          onWatch={(room) => void send(() => lobby.watch(room.code))()}
        />
      </div>

      {/* Opened inside the page, so it works with no internet too. */}
      <a className="front__corner" href={LOCAL} onClick={(event) => followLink(event, LOCAL)}>
        Play on one screen
      </a>
    </main>
  );
}

/** The public rooms: those taking players first (Join), then started ones (Watch). */
export function RoomList({
  rooms,
  problem,
  disabled,
  waiting,
  note,
  onJoin,
  onWatch,
}: {
  rooms: readonly RoomListing[] | null;
  problem: string | null;
  disabled: boolean;
  /** The server isn't connected yet: the note says so, and there is no list to wait for. */
  waiting: boolean;
  note: ReactNode;
  onJoin: (room: RoomListing) => void;
  onWatch: (room: RoomListing) => void;
}) {
  return (
    <section className="home__rooms" aria-labelledby="rooms-title">
      <div className="home__roomsInner">
        <h2 id="rooms-title">Public rooms</h2>
        {note}
        {rooms === null && waiting && !problem ? null : rooms === null ? (
          <p className="home__empty">{problem ?? "Looking for rooms…"}</p>
        ) : rooms.length === 0 ? (
          // A list loaded before the connection went says nothing now: Play waits too.
          waiting ? null : <p className="home__empty">No public rooms right now. Press Play to open one.</p>
        ) : (
          <ul className="home__list">
            {rooms.map((room) => {
              const full = !room.started && !hasRoomForPerson(room);
              return (
                <li key={room.code} className="home__room">
                  <span className="home__info">
                    <span className="home__host">
                      <strong>{room.host}</strong> <span className="room-code">{room.code}</span>
                    </span>
                    <span>
                      {describeListing(room)}
                      {room.bots > 0 && <BotMark />}
                    </span>
                    <span className="home__pips" aria-hidden>
                      {Array.from({ length: room.maxPlayers }, (_, i) => (
                        <i key={i} className={i < room.players ? "home__pip home__pip--taken" : "home__pip"} />
                      ))}
                    </span>
                  </span>
                  {!room.started && (
                    <button type="button" className="home__join" disabled={disabled || full} onClick={() => onJoin(room)}>
                      {full ? "Full" : "Join"}
                    </button>
                  )}
                  <button type="button" className="text-button" disabled={disabled} onClick={() => onWatch(room)}>
                    Watch
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {rooms !== null && problem && <p>{problem}</p>}
      </div>
    </section>
  );
}

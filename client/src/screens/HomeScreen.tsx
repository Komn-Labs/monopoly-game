/**
 * The home page (step 7.2): a nickname, quick play, a new room, a code to
 * join or watch, and the public rooms to join or watch. Opened at `/`, and at
 * a room's link (`/room/CODE`) with the code already in the box.
 */
import { useEffect, useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH, MAX_PLAYERS, MIN_PLAYERS, type RoomListing, type RoomVisibility } from "@game/shared";
import { Board } from "../board/Board.js";
import { describeListing, loadNickname, pickRoomToJoin, saveNickname } from "../game/rooms.js";
import { useRoomList, type RoomList as RoomListState } from "../game/useRoomList.js";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { LOCAL } from "../route.js";

/** This browser's storage for the nickname; none (storage turned off) only means the name isn't remembered. */
const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** `invitedTo`: the room code in the address (someone shared a link), put in the code box. */
export function HomeScreen({ lobby, invitedTo = null }: { lobby: OnlineLobby; invitedTo?: string | null }) {
  const list = useRoomList(lobby.connected && !lobby.comingBack);
  return <HomeView lobby={lobby} invitedTo={invitedTo} list={list} />;
}

/** The home page with its room list given (so it can be shown without a server). */
export function HomeView({ lobby, invitedTo = null, list }: { lobby: OnlineLobby; invitedTo?: string | null; list: RoomListState }) {
  const [name, setName] = useState(() => loadNickname(storage()));
  const [code, setCode] = useState(invitedTo ?? "");
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [visibility, setVisibility] = useState<RoomVisibility>("private");
  const [sending, setSending] = useState(false);

  useEffect(() => saveNickname(storage(), name), [name]);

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
    const open = pickRoomToJoin(await list.refresh());
    if (open) await lobby.join(open.code, name);
    else await lobby.create(name, 4, "public");
  });

  return (
    <main className="app">
      <Board players={[]}>
        <div className="setup online home">
          <h1 className="board__title">Board Game</h1>
          {lobby.comingBack && <p className="online__note">Getting back to your game…</p>}
          {invitedTo && !lobby.comingBack && (
            <p className="online__note">
              You were invited to room <span className="online__room">{invitedTo}</span>. Enter your name and press Join.
            </p>
          )}

          <label className="online__field">
            Your name
            <input className="setup__name" value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
          </label>

          <button type="button" className="roll-button home__play" disabled={disabled} onClick={() => void quickPlay()}>
            Play
          </button>
          <p className="online__note">Joins a public room that is waiting for players, or opens one.</p>

          <form className="online__row" onSubmit={(event) => void send(() => lobby.create(name, maxPlayers, visibility))(event)}>
            <label className="online__field">
              Players
              <select value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
                {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="online__field">
              Room
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as RoomVisibility)}>
                <option value="private">Private: only with the code</option>
                <option value="public">Public: listed for anyone</option>
              </select>
            </label>
            <button type="submit" className="roll-button" disabled={disabled}>
              Create a room
            </button>
          </form>

          <form className="online__row" onSubmit={(event) => void send(() => lobby.join(code, name))(event)}>
            <label className="online__field">
              Room code
              <input className="setup__name online__code" value={code} maxLength={8} onChange={(e) => setCode(e.target.value)} />
            </label>
            <button type="submit" className="roll-button" disabled={disabled}>
              Join
            </button>
            <button type="button" className="roll-button home__watch" disabled={disabled || code.trim() === ""} onClick={() => void send(() => lobby.watch(code))()}>
              Watch
            </button>
          </form>

          <RoomList
            rooms={list.rooms}
            problem={list.problem}
            disabled={disabled}
            onJoin={(room) => void send(() => lobby.join(room.code, name))()}
            onWatch={(room) => void send(() => lobby.watch(room.code))()}
          />

          {!lobby.connected && <p className="error">Connecting to the server…</p>}
          {lobby.error && (
            <p className="error" role="alert">
              {lobby.error}
            </p>
          )}
          <a className="link-button" href={LOCAL}>
            Play on one screen instead →
          </a>
        </div>
      </Board>
    </main>
  );
}

/** The public rooms: those taking players first (Join), then started ones (Watch). */
export function RoomList({
  rooms,
  problem,
  disabled,
  onJoin,
  onWatch,
}: {
  rooms: readonly RoomListing[] | null;
  problem: string | null;
  disabled: boolean;
  onJoin: (room: RoomListing) => void;
  onWatch: (room: RoomListing) => void;
}) {
  return (
    <section className="home__rooms" aria-label="Public rooms">
      <h2 className="home__heading">Public rooms</h2>
      {rooms === null ? (
        <p className="online__note">{problem ?? "Looking for rooms…"}</p>
      ) : rooms.length === 0 ? (
        <p className="online__note">No public rooms right now. Press Play to open one.</p>
      ) : (
        <ul className="home__list">
          {rooms.map((room) => {
            const full = !room.started && room.players >= room.maxPlayers;
            return (
              <li key={room.code} className="home__room">
                <span className="online__room">{room.code}</span>
                <span className="home__host">{room.host}</span>
                <span className="online__note">{describeListing(room)}</span>
                {!room.started && (
                  <button type="button" className="roll-button" disabled={disabled || full} onClick={() => onJoin(room)}>
                    {full ? "Full" : "Join"}
                  </button>
                )}
                <button type="button" className="link-button" disabled={disabled} onClick={() => onWatch(room)}>
                  Watch
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {rooms !== null && problem && <p className="online__note">{problem}</p>}
    </section>
  );
}

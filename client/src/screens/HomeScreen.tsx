/**
 * The home page (step 7.2): a nickname, quick play, a new room, a code to
 * join or watch, and the public rooms to join or watch. Opened at `/`; a
 * room's invite link (`/room/CODE`) opens the invite page instead
 * (`InviteScreen.tsx`).
 */
import { useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH, MAX_PLAYERS, MIN_PLAYERS, type RoomListing, type RoomVisibility } from "@game/shared";
import { LobbyPage } from "./LobbyPage.js";
import { ServerNote } from "./ErrorScreens.js";
import { describeListing, pickRoomToJoin } from "../game/rooms.js";
import { useNickname } from "../game/useNickname.js";
import { useRoomList, type RoomList as RoomListState } from "../game/useRoomList.js";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { LOCAL } from "../route.js";

export function HomeScreen({ lobby }: { lobby: OnlineLobby }) {
  const list = useRoomList(lobby.connected && !lobby.comingBack);
  return <HomeView lobby={lobby} list={list} />;
}

/** The home page with its room list given (so it can be shown without a server). */
export function HomeView({ lobby, list }: { lobby: OnlineLobby; list: RoomListState }) {
  const [name, setName] = useNickname();
  const [code, setCode] = useState("");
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
    const open = pickRoomToJoin(await list.refresh());
    if (open) await lobby.join(open.code, name);
    else await lobby.create(name, 4, "public");
  });

  return (
    <LobbyPage wide>
      {lobby.comingBack && <p className="online__note">Getting back to your game…</p>}

      <div className="lobby__columns">
        <div className="lobby__play">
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
        </div>

        <RoomList
          rooms={list.rooms}
          problem={list.problem}
          disabled={disabled}
          onJoin={(room) => void send(() => lobby.join(room.code, name))()}
          onWatch={(room) => void send(() => lobby.watch(room.code))()}
        />
      </div>

      <ServerNote server={lobby.server} />
      {lobby.error && (
        <p className="error" role="alert">
          {lobby.error}
        </p>
      )}
      <a className="link-button" href={LOCAL}>
        Play on one screen instead →
      </a>
    </LobbyPage>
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
                <span className="home__info">
                  <span className="home__host">{room.host}</span>
                  <span className="online__note">{describeListing(room)}</span>
                </span>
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

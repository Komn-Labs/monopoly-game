/**
 * A plain way into an online game until the lobby screens of Phase 7: create
 * a room or join one by its code, then wait in it until the host starts.
 * Opened with `?online` in the address.
 */
import { ChatPanel } from "../panels/ChatPanel.js";
import { useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH, MAX_PLAYERS, MIN_PLAYERS, type RoomVisibility } from "@game/shared";
import { Board } from "../board/Board.js";
import { PlayerToken } from "../board/PlayerToken.js";
import type { OnlineLobby, OnlineWaiting } from "../game/useOnlineGame.js";

/** The address of the one-screen game: the home page without `?online`. */
const LOCAL_ADDRESS = "/";

/** `invitedTo`: the room code in the address (someone shared a link), put in the code box. */
export function LobbyScreen({ lobby, invitedTo = null }: { lobby: OnlineLobby; invitedTo?: string | null }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState(invitedTo ?? "");
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [visibility, setVisibility] = useState<RoomVisibility>("private");
  const [sending, setSending] = useState(false);

  const send = (request: () => Promise<void>) => async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      await request();
    } finally {
      setSending(false);
    }
  };
  const disabled = sending || !lobby.connected || lobby.comingBack;

  return (
    <main className="app">
      <Board players={[]}>
        <div className="setup online">
          <h1 className="board__title">Board Game</h1>
          <h2 className="setup__heading">Play online</h2>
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

          <form className="online__row" onSubmit={send(() => lobby.create(name, maxPlayers, visibility))}>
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

          <form className="online__row" onSubmit={send(() => lobby.join(code, name))}>
            <label className="online__field">
              Room code
              <input className="setup__name online__code" value={code} maxLength={8} onChange={(e) => setCode(e.target.value)} />
            </label>
            <button type="submit" className="roll-button" disabled={disabled}>
              Join
            </button>
          </form>

          {!lobby.connected && <p className="error">Connecting to the server…</p>}
          {lobby.error && (
            <p className="error" role="alert">
              {lobby.error}
            </p>
          )}
          <a className="link-button" href={LOCAL_ADDRESS}>
            ← Play on one screen instead
          </a>
        </div>
      </Board>
    </main>
  );
}

/** The server runs another version of the game: everyone in a room must run the same rules. */
export function OutdatedScreen() {
  return (
    <main className="app">
      <Board players={[]}>
        <div className="setup online">
          <h1 className="board__title">Board Game</h1>
          <h2 className="setup__heading">A new version is out</h2>
          <p className="online__note">The game has been updated. Reload the page to play with everyone else.</p>
          <button type="button" className="roll-button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </Board>
    </main>
  );
}

export function WaitingScreen({ waiting }: { waiting: OnlineWaiting }) {
  const { room, me } = waiting;
  const isHost = room.hostId === me;
  const enough = room.seats.length >= MIN_PLAYERS;
  return (
    <main className="app game game--chat game--waiting">
      <aside className="chat-column">
        <ChatPanel chat={waiting.chat} colorOf={(id) => room.seats.find((seat) => seat.id === id)?.color} />
      </aside>
      <Board players={[]}>
        <div className="setup online">
          <h1 className="board__title">Board Game</h1>
          <h2 className="setup__heading">
            Room <span className="online__room">{room.code}</span>
          </h2>
          <p className="online__note">
            {room.visibility === "public" ? "A public room: anyone can join from the room list, or" : "A private room: friends join only"}{" "}
            with this code. {room.seats.length} of {room.maxPlayers} seats taken.</p>
          <ol className="setup__rows">
            {room.seats.map((seat) => (
              <li key={seat.id} className="setup__row">
                <PlayerToken color={seat.color} className="setup__token" />
                <span>
                  {seat.name}
                  {seat.id === me && " (you)"}
                  {seat.id === room.hostId && " · host"}
                  {room.away.includes(seat.id) && " · connection lost"}
                </span>
              </li>
            ))}
          </ol>
          {isHost ? (
            <button type="button" className="roll-button" disabled={!enough} onClick={() => void waiting.start({})}>
              {enough ? "Start the game" : `Waiting for at least ${MIN_PLAYERS} players`}
            </button>
          ) : (
            <p className="online__note">Waiting for the host to start the game…</p>
          )}
          {waiting.error && (
            <p className="error" role="alert">
              {waiting.error}
            </p>
          )}
          <button type="button" className="link-button" onClick={waiting.leave}>
            Leave the room
          </button>
        </div>
      </Board>
    </main>
  );
}

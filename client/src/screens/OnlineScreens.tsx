/** The screens around an online game: a new version is out, and the waiting room before the host starts. */
import { ChatPanel } from "../panels/ChatPanel.js";
import { MIN_PLAYERS } from "@game/shared";
import { Board } from "../board/Board.js";
import { PlayerToken } from "../board/PlayerToken.js";
import type { OnlineWaiting } from "../game/useOnlineGame.js";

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
  const watching = me === null;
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
          {watching ? (
            <p className="online__note">You are watching: the game shows here when the host starts it.</p>
          ) : isHost ? (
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
            {watching ? "Stop watching" : "Leave the room"}
          </button>
        </div>
      </Board>
    </main>
  );
}

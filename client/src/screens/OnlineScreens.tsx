/** The screens around an online game: a new version is out, and the waiting room before the host starts. */
import { ChatPanel } from "../panels/ChatPanel.js";
import { MIN_PLAYERS } from "@game/shared";
import { ColorPicker } from "./ColorPicker.js";
import { InviteLink } from "./InviteLink.js";
import { ConnectionBanner } from "./ErrorScreens.js";
import { ThemePicker } from "./ThemePicker.js";
import { RoomSettings } from "./RoomSettings.js";
import { LobbyPage } from "./LobbyPage.js";
import { PlayerToken } from "../board/PlayerToken.js";
import type { OnlineWaiting } from "../game/useOnlineGame.js";

/** The server runs another version of the game: everyone in a room must run the same rules. */
export function OutdatedScreen() {
  return (
    <LobbyPage>
      <h2 className="lobby__heading">A new version is out</h2>
      <p className="online__note">The game has been updated. Reload the page to play with everyone else.</p>
      <button type="button" className="roll-button" onClick={() => window.location.reload()}>
        Reload
      </button>
    </LobbyPage>
  );
}

export function WaitingScreen({ waiting }: { waiting: OnlineWaiting }) {
  const { room, me } = waiting;
  const watching = me === null;
  const isHost = room.hostId === me;
  const mine = room.seats.find((seat) => seat.id === me);
  const enough = room.seats.length >= MIN_PLAYERS;
  return (
    <LobbyPage
      aside={
        <aside className="chat-column">
          <ChatPanel chat={waiting.chat} colorOf={(id) => room.seats.find((seat) => seat.id === id)?.color} />
        </aside>
      }
    >
      <ConnectionBanner />
      <h2 className="lobby__heading">
        Room <span className="online__room">{room.code}</span>
      </h2>
      <p className="online__note">
        {room.visibility === "public" ? "A public room: anyone can join from the room list, or" : "A private room: friends join only"} with this
        code or link. {room.seats.length} of {room.maxPlayers} seats taken.
      </p>
      <InviteLink code={room.code} />
      <ol className="setup__rows lobby__seats">
        {room.seats.map((seat) => (
          <li key={seat.id} className="setup__row">
            <PlayerToken color={seat.color} className="setup__token" up={seat.id === me} />
            <span>
              {seat.name}
              {seat.id === me && " (you)"}
              {seat.id === room.hostId && " · host"}
              {room.away.includes(seat.id) && " · connection lost"}
            </span>
          </li>
        ))}
      </ol>
      {mine && (
        <div className="lobby__colors">
          <span>Your colour</span>
          <ColorPicker
            label="Your colour"
            value={mine.color}
            taken={room.seats.map((seat) => seat.color)}
            onPick={(color) => void waiting.chooseColor(color)}
          />
        </div>
      )}
      <ThemePicker
        value={room.settings.themeId}
        canChange={isHost}
        onPick={(themeId) => void waiting.changeSettings({ themeId })}
      />
      <RoomSettings room={room} canChange={isHost} onChange={(change) => void waiting.changeSettings(change)} />
      {watching ? (
        <p className="online__note">You are watching: the game shows here when the host starts it.</p>
      ) : isHost ? (
        <button type="button" className="roll-button" disabled={!enough} onClick={() => void waiting.start()}>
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
    </LobbyPage>
  );
}

/** The screens around an online game: a new version is out, and the waiting room before the host starts. */
import { ChatPanel } from "../panels/ChatPanel.js";
import { MIN_PLAYERS } from "@game/shared";
import { ColorPicker } from "./ColorPicker.js";
import { InviteLink } from "./InviteLink.js";
import { ConnectionBanner } from "./ErrorScreens.js";
import { RoomTheme } from "./RoomTheme.js";
import { RoomSettings } from "./RoomSettings.js";
import { LobbyPage } from "./LobbyPage.js";
import { Stage } from "./Stage.js";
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

/**
 * The waiting room: the chat, the players on their stage, and under it each
 * player's own piece, the house rules, the theme and Start.
 */
export function WaitingScreen({ waiting }: { waiting: OnlineWaiting }) {
  const { room, me } = waiting;
  const watching = me === null;
  const isHost = room.hostId === me;
  const mine = room.seats.find((seat) => seat.id === me);
  const host = room.seats.find((seat) => seat.id === room.hostId)?.name ?? "the host";
  const enough = room.seats.length >= MIN_PLAYERS;
  // data-picked: the page leans a little towards the picked theme's colours, and fades over when it changes.
  return (
    <main className="room" data-picked={room.settings.themeId}>
      <p className="brand room__brand">Board Game</p>
      <aside className="sheet room__chat">
        <h2>Chat</h2>
        <ChatPanel chat={waiting.chat} colorOf={(id) => room.seats.find((seat) => seat.id === id)?.color} drawn />
      </aside>

      <div className="room__main">
        <ConnectionBanner />
        <header className="room__head">
          <div className="room__title">
            <h1>
              Room <span className="room-code">{room.code}</span>
            </h1>
            <p>
              {room.visibility === "public" ? "Public" : "Private"} room, {room.seats.length} of {room.maxPlayers} seats taken
            </p>
          </div>
          <InviteLink code={room.code} />
          <button type="button" className="text-button" onClick={waiting.leave}>
            {watching ? "Stop watching" : "Leave"}
          </button>
        </header>

        <Stage room={room} me={me} />

        <div className={mine ? "room__low" : "room__low room__low--watching"}>
          {mine && (
            <section className="sheet room__piece" aria-labelledby="piece-title">
              <h2 id="piece-title">Your piece</h2>
              <ColorPicker
                label="Your piece"
                value={mine.color}
                taken={room.seats.map((seat) => seat.color)}
                onPick={(color) => void waiting.chooseColor(color)}
              />
            </section>
          )}
          <RoomSettings room={room} canChange={isHost} onChange={waiting.changeSettings} />
          <div className="room__end">
            <RoomTheme value={room.settings.themeId} canChange={isHost} onPick={(themeId) => void waiting.changeSettings({ themeId })} />
            {waiting.error && (
              <p className="error" role="alert">
                {waiting.error}
              </p>
            )}
            {isHost ? (
              <button type="button" className="big-button" disabled={!enough} onClick={() => void waiting.start()}>
                {enough ? "Start the game" : `Waiting for ${MIN_PLAYERS} players`}
              </button>
            ) : (
              <p className="room__waiting" role="status">
                {watching ? `You are watching. The game shows here when ${host} starts it.` : `Waiting for ${host} to start the game`}
              </p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

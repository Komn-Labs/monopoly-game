/** The screens around an online game: a new version is out, and the waiting room before the host starts. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { MIN_PLAYERS, THEMES, type PlayerId } from "@game/shared";
import { IN_APP } from "../nativeApp/inApp.js";
import { UpdateScreen } from "../nativeApp/UpdateScreen.js";
import { CallMark } from "../panels/CallBar.js";
import { ChatPanel } from "../panels/ChatPanel.js";
import { Sheet } from "../panels/PhoneParts.js";
import { CHAT_FOLDED, useScreenTheme, useTouchScreen, useUprightRoom } from "../game/usePhoneLayout.js";
import { useScreenAwake } from "../game/phoneFeatures.js";
import { LOOKS, LookOf } from "../themes/ThemeRoot.js";
import { ColorPicker } from "./ColorPicker.js";
import { NotifyBell } from "../app/Notify.js";
import { NewVersionScreen } from "../app/NewVersionScreen.js";
import { InviteLink } from "./InviteLink.js";
import { ConnectionBanner } from "./ErrorScreens.js";
import { RoomTheme } from "./RoomTheme.js";
import { RoomSettings, rulesSummary } from "./RoomSettings.js";
import { RoomIcon } from "./RoomIcons.js";
import { LobbyPage } from "./LobbyPage.js";
import { Stage } from "./Stage.js";
import type { OnlineWaiting } from "../game/useOnlineGame.js";

/**
 * The server runs another version of the game: everyone in a room must run the same rules.
 * The new version comes by itself: in the app its files are fetched (nativeApp/UpdateScreen.tsx), on the website the service
 * worker's (app/NewVersionScreen.tsx).
 */
export function OutdatedScreen({ inApp = IN_APP }: { inApp?: boolean }) {
  return inApp ? <UpdateScreen /> : <NewVersionScreen />;
}

/**
 * A computer too narrow for the chat beside the board (11.10): the chat opens
 * as a sheet from a button in the top bar instead. room.css changes the layout
 * at the same width.
 */
export const ROOM_NARROW = CHAT_FOLDED;

function watchNarrow(changed: () => void): () => void {
  const query = typeof window === "undefined" ? undefined : window.matchMedia?.(ROOM_NARROW);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}

const narrowNow = (): boolean => typeof window !== "undefined" && (window.matchMedia?.(ROOM_NARROW).matches ?? false);

/** Which part of the waiting room is open as a sheet (on a phone; the chat also on a narrow computer). */
type RoomSheet = "theme" | "rules" | "chat";

/** The newest chat message in a few words, for the row that opens the chat on a phone. */
function lastLine(chat: OnlineWaiting["chat"]): string {
  const last = chat.messages.at(-1);
  if (!last) return "No messages yet";
  const who = last.from === chat.me ? "You" : last.name;
  return `${who}: ${last.voice ? "Voice message" : last.text}`;
}

/**
 * The waiting room (11.10): the board the game will be played on, in 3D, with
 * the players standing under it; the theme and the house rules on the left, the
 * chat on the right, and at the foot each player's own piece and Start. On a
 * phone one screen: the board and the players, then a row each for the theme,
 * your piece, the rules and the chat (the theme, rules and chat open as sheets).
 * On a computer too narrow for the chat beside the board, the chat opens as a
 * sheet from the top bar.
 * `phone`, `narrow`: draw it for a phone or a narrow computer whatever the screen (tests).
 */
export function WaitingScreen({ waiting, phone: phoneGiven, narrow: narrowGiven }: { waiting: OnlineWaiting; phone?: boolean; narrow?: boolean }) {
  const touch = useTouchScreen();
  const phoneNow = useUprightRoom();
  const phone = phoneGiven ?? phoneNow;
  // Waiting for friends can take minutes, and a dark phone loses its connection.
  useScreenAwake(phone || touch);
  const narrowSeen = useSyncExternalStore(watchNarrow, narrowNow, narrowNow);
  // The chat is folded away (a row on a phone, a button on a narrow computer) and opens as a sheet.
  const chatFolded = phone || (narrowGiven ?? narrowSeen);
  const { room, me, chat } = waiting;
  const watching = me === null;
  const isHost = room.hostId === me;
  const mine = room.seats.find((seat) => seat.id === me);
  const host = room.seats.find((seat) => seat.id === room.hostId)?.name ?? "the host";
  const enough = room.seats.length >= MIN_PLAYERS;
  const theme = THEMES.find(({ id }) => id === room.settings.themeId) ?? THEMES[0];
  const look = LOOKS[theme.id];
  // The pieces the game will have on this screen: a phone plays every game with Model city's.
  const pieces = useScreenTheme(theme.id);
  const [sheet, setSheet] = useState<RoomSheet | null>(null);
  // Folded away, the chat counts what others have said since it was last open.
  const heard = chat.messages.filter((message) => message.from !== chat.me).length;
  const [seen, setSeen] = useState(0);
  // What shows on the screen counts as read: the open sheet, or the chat column on a wide computer.
  useEffect(() => {
    if (sheet === "chat" || !chatFolded) setSeen(heard);
  }, [sheet, heard, chatFolded]);
  const unread = sheet === "chat" || !chatFolded ? 0 : Math.max(0, heard - seen);

  const colorOf = (id: PlayerId) => room.seats.find((seat) => seat.id === id)?.color;
  const here = room.seats.length - room.away.length;
  const leaveText = watching ? "Stop watching" : "Leave";
  const themePicker = <RoomTheme value={theme.id} canChange={isHost} onPick={(themeId) => void waiting.changeSettings({ themeId })} />;
  const rules = <RoomSettings room={room} canChange={isHost} onChange={waiting.changeSettings} />;
  const chatPanel = <ChatPanel chat={chat} colorOf={colorOf} drawn />;
  const owners = Object.fromEntries(room.seats.filter((seat) => seat.id !== me).map((seat) => [seat.color, seat.name]));
  const piece = mine && (
    <LookOf theme={pieces}>
      <ColorPicker label="Your piece" value={mine.color} taken={room.seats.map((seat) => seat.color)} owners={owners} onPick={(color) => void waiting.chooseColor(color)} />
    </LookOf>
  );

  // data-picked: the page leans towards the picked theme's colours, and fades over when it changes.
  return (
    <main className={phone ? "room room--phone" : "room"} data-picked={theme.id}>
      <header className="room__top">
        <h1>
          Room <span className="room-code">{room.code}</span>
        </h1>
        <p className="room__meta">
          <span className="room__dot" aria-hidden />
          {room.visibility === "public" ? "Public" : "Private"}
          <span className="room__sep" aria-hidden>
            •
          </span>
          {room.seats.length} of {room.maxPlayers} seats
        </p>
        {chatFolded && !phone && (
          <button type="button" className="room__chat-open" onClick={() => setSheet("chat")} aria-label={unread > 0 ? `Room chat, ${unread} new` : "Room chat"}>
            <RoomIcon name="chat" />
            <CallMark call={chat.call} />
            Chat
            {unread > 0 && (
              <span className="room__badge" aria-hidden>
                {unread}
              </span>
            )}
          </button>
        )}
        <InviteLink code={room.code} label={phone ? "Invite" : "Copy invite link"} className="invite--top" />
        {mine && <NotifyBell className="room__bell" />}
        <button type="button" className="room__leave" onClick={waiting.leave} aria-label={phone ? leaveText : undefined} title={phone ? leaveText : undefined}>
          <RoomIcon name="leave" />
          {!phone && leaveText}
        </button>
      </header>
      <ConnectionBanner watching={watching} />

      <section className="room__middle" aria-label="The board and the players">
        <img className="room__board" src={look.room.board} alt={`The board you will play on: ${theme.name}`} draggable={false} />
        <Stage room={room} me={me} look={LOOKS[pieces]} onAddBot={isHost ? () => void waiting.addBot() : undefined} onRemoveBot={isHost ? (id) => void waiting.removeBot(id) : undefined} />
      </section>

      {phone ? (
        <section className="room-card room__rows">
          <button type="button" className="room__row" onClick={() => setSheet("theme")}>
            <img className="room__row-picture" src={look.room.picture} alt="" />
            <span className="room__row-text">
              <span className="room__row-key">Board theme</span>
              <span className="room__row-theme">{theme.name}</span>
            </span>
            <RoomIcon name="next" />
          </button>
          {mine && (
            <div className="room__row room__row--piece">
              <span className="room__row-key">Your piece</span>
              {piece}
            </div>
          )}
          <button type="button" className="room__row" onClick={() => setSheet("rules")}>
            <span className="room__row-icon">
              <RoomIcon name="rules" />
            </span>
            <span className="room__row-text">
              <span className="room__row-title">House rules</span>
              <span className="room__row-line">{rulesSummary(room)}</span>
            </span>
            <RoomIcon name="next" />
          </button>
          <button type="button" className="room__row" onClick={() => setSheet("chat")}>
            <span className="room__row-icon">
              <RoomIcon name="chat" />
              {unread > 0 && <span className="room__badge">{unread}</span>}
              <CallMark call={chat.call} />
            </span>
            <span className="room__row-text">
              <span className="room__row-title">Room chat</span>
              <span className="room__row-line">{lastLine(chat)}</span>
            </span>
            <RoomIcon name="next" />
          </button>
        </section>
      ) : (
        <>
          <aside className="room__side">
            {themePicker}
            {rules}
          </aside>
          {!chatFolded && (
            <aside className="room-card room__chat" aria-labelledby="chat-title">
              <h2 id="chat-title">
                <RoomIcon name="chat" />
                Room chat
                <span className="room__here">
                  <RoomIcon name="people" />
                  {here} here
                </span>
              </h2>
              {chatPanel}
            </aside>
          )}
        </>
      )}

      <footer className="room-card room__dock">
        {!phone &&
          (mine ? (
            <section className="room__piece" aria-labelledby="piece-title">
              <h2 id="piece-title">Your piece</h2>
              {piece}
            </section>
          ) : (
            <p className="room__watching">You are watching this room.</p>
          ))}
        <div className="room__go">
          {waiting.error && (
            <p className="error" role="alert">
              {waiting.error}
            </p>
          )}
          {isHost ? (
            <button type="button" className="room__start" disabled={!enough} onClick={() => void waiting.start()}>
              {enough ? "Start game" : `Waiting for ${MIN_PLAYERS} players`}
              {enough && <RoomIcon name="arrow" />}
            </button>
          ) : (
            <p className="room__waiting" role="status">
              {watching ? `You are watching. The game shows here when ${host} starts it.` : `Waiting for ${host} to start the game`}
            </p>
          )}
        </div>
      </footer>

      {sheet === "theme" && (
        <Sheet title="Board theme" onClose={() => setSheet(null)}>
          {themePicker}
        </Sheet>
      )}
      {sheet === "rules" && (
        <Sheet title="House rules" onClose={() => setSheet(null)}>
          {rules}
        </Sheet>
      )}
      {sheet === "chat" && (
        <Sheet title="Room chat" onClose={() => setSheet(null)}>
          <div className="room__chat room__chat--sheet">{chatPanel}</div>
        </Sheet>
      )}
    </main>
  );
}

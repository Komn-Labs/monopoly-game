/**
 * The invite page (step 7.5): what a friend sees on opening a room's invite
 * link (`/room/CODE`) without a seat there. It asks only for a nickname (the
 * one this browser used last is filled in), then joins. Once the host has
 * started, nobody can join, but anyone with the link can watch (SPEC.md Part
 * 2, C2), so Watch is offered too.
 */
import { useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH } from "@game/shared";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { useNickname } from "../game/useNickname.js";
import { HOME, goTo } from "../route.js";
import { CityPicture } from "./CityPicture.js";
import { ServerNote } from "./ErrorScreens.js";

export function InviteScreen({ lobby, code }: { lobby: OnlineLobby; code: string }) {
  const [name, setName] = useNickname();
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

  return (
    <main className="front front--invite">
      <div className="front__top">
        <header className="front__title">
          <p className="brand">Board Game</p>
          <h1>Come and play</h1>
          <p>
            You're invited to room <strong className="room-code">{code}</strong>.
          </p>
        </header>
        <CityPicture />

        <form className="sheet front__panel" onSubmit={(event) => void send(() => lobby.join(code, name))(event)}>
          {lobby.comingBack ? (
            <p>Getting back to your game…</p>
          ) : (
            <>
              <label className="field">
                Your name
                <input value={name} maxLength={MAX_NAME_LENGTH} autoComplete="off" autoFocus onChange={(e) => setName(e.target.value)} />
              </label>
              <button type="submit" className="big-button" disabled={disabled || name.trim() === ""}>
                Join the room
              </button>
              <p className="front__note">
                Has the game started already? You can still{" "}
                <button type="button" className="text-button" disabled={disabled} onClick={() => void send(() => lobby.watch(code))()}>
                  watch it
                </button>
              </p>
            </>
          )}
          <ServerNote server={lobby.server} />
          {lobby.error && (
            <p className="error" role="alert">
              {lobby.error}
            </p>
          )}
        </form>
        <a
          className="front__corner"
          href={HOME}
          onClick={(event) => {
            event.preventDefault();
            goTo(HOME);
          }}
        >
          Go to the home page
        </a>
      </div>
    </main>
  );
}

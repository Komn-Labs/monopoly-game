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
import { LobbyPage } from "./LobbyPage.js";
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
    <LobbyPage>
      {lobby.comingBack ? (
        <p className="online__note">Getting back to your game…</p>
      ) : (
        <>
          <h2 className="lobby__heading">
            You're invited to room <span className="online__room">{code}</span>
          </h2>
          <form className="invite__form" onSubmit={(event) => void send(() => lobby.join(code, name))(event)}>
            <label className="online__field">
              Your name
              <input
                className="setup__name"
                value={name}
                maxLength={MAX_NAME_LENGTH}
                autoFocus
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button type="submit" className="roll-button" disabled={disabled || name.trim() === ""}>
              Join
            </button>
          </form>
          <p className="online__note">
            Has the game started already? You can still{" "}
            <button type="button" className="link-button invite__watch" disabled={disabled} onClick={() => void send(() => lobby.watch(code))()}>
              watch it
            </button>
            .
          </p>
        </>
      )}
      <ServerNote server={lobby.server} />
      {lobby.error && (
        <p className="error" role="alert">
          {lobby.error}
        </p>
      )}
      <a
        className="link-button"
        href={HOME}
        onClick={(event) => {
          event.preventDefault();
          goTo(HOME);
        }}
      >
        Go to the home page instead →
      </a>
    </LobbyPage>
  );
}

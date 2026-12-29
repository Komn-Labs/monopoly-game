/**
 * The invite page (step 7.5): what a friend sees on opening a room's invite
 * link (`/room/CODE`) without a seat there. It asks only for a nickname (the
 * one this browser used last is filled in), then joins. Once the host has
 * started, nobody can join, but anyone with the link can watch (SPEC.md Part
 * 2, C2), so Just watch is offered too. It is the home page's own look, with each
 * control where that page has one of its size (HomeFrame.tsx).
 */
import { useState, type FormEvent } from "react";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { useNickname } from "../game/useNickname.js";
import { HOME, followLink } from "../route.js";
import { ServerNote } from "./ErrorScreens.js";
import { HomeFrame, HomeNotes, Icon, NameBox } from "./HomeFrame.js";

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

  /** Only for a moment: the button keeps its colour, as Quick Play does. */
  const soon = sending || lobby.server === "connecting";

  return (
    <HomeFrame
      corner={
        <a className="home__to-home" href={HOME} onClick={(event) => followLink(event, HOME)}>
          <Icon name="house" />
          <span>Home page</span>
        </a>
      }
    >
      <HomeNotes lobby={lobby} code={code} />
      <p className="home__invited">
        You're invited to room <strong className="room-code">{code}</strong>
      </p>
      {!lobby.comingBack && (
        <form className="home__part" aria-label="Join the room" onSubmit={(event) => void send(() => lobby.join(code, name))(event)}>
          <NameBox name={name} onName={setName} autoFocus />
          <button type="submit" className={`plate home__red home__join ${soon ? "home__red--soon" : ""}`} disabled={disabled || name.trim() === ""}>
            Join Room
          </button>
          {/* While the server wakes up, what it says stands here, as on the home page. */}
          {lobby.server !== "waking" && (
            <button type="button" className="plate home__quiet home__watch" disabled={disabled} aria-describedby="just-watch" onClick={() => void send(() => lobby.watch(code))()}>
              <Icon name="eye" />
              Just watch
            </button>
          )}
          <span id="just-watch" className="home__unseen">
            Works after the game has started too.
          </span>
        </form>
      )}
      <div className="home__server">
        <ServerNote server={lobby.server} />
      </div>
    </HomeFrame>
  );
}

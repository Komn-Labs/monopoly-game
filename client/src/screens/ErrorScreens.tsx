/**
 * The error screens of online play (step 7.6): no blank or broken screens.
 * Each says what went wrong and offers a way on (home, watch, try again,
 * reload). The words come from `game/problems.ts`.
 */
import { Component, useCallback, useState, type ErrorInfo, type ReactNode } from "react";
import type { RemovalReason } from "@game/shared";
import { OFFLINE, REMOVED_BECAUSE, SERVER_DOWN, WAKING, describeProblem, type Problem, type ServerWait } from "../game/problems.js";
import { HOME, LOCAL, followLink } from "../route.js";
import { retryNow, useServerConnected } from "../socket.js";
import { lastLook } from "../loading/lastLook.js";
import { WaitPanel } from "../loading/WaitPanel.js";
import { LobbyPage } from "./LobbyPage.js";

/** A join or watch refused for good, or a room this tab is no longer in. */
export function ProblemScreen({ problem, onWatch, onHome }: { problem: Problem; onWatch: (code: string) => void; onHome: () => void }) {
  const { title, text, ways } = describeProblem(problem);
  return (
    <LobbyPage>
      <h2 className="lobby__heading">{title}</h2>
      <p className="online__note problem__text" role="alert">
        {text}
      </p>
      <div className="problem__ways">
        {ways.map((way, i) =>
          way === "watch" && problem.kind !== "left-room" ? (
            <button key={way} type="button" className={i === 0 ? "roll-button" : "secondary-button"} onClick={() => onWatch(problem.code)}>
              Watch the game
            </button>
          ) : way === "home" ? (
            <button key={way} type="button" className={i === 0 ? "roll-button" : "secondary-button"} onClick={onHome}>
              Go to the home page
            </button>
          ) : null,
        )}
      </div>
    </LobbyPage>
  );
}

/**
 * Under the home and invite pages while the server isn't connected yet: the
 * page stays usable meanwhile. A line at first (most connections take far
 * less than a second); while a sleeping server wakes, the loading panel, with
 * its progress, steps and a game to play (loading/WaitPanel.tsx). When the
 * server answers the panel says so for a moment, or until closed if its game
 * is being played.
 */
export function ServerNote({ server }: { server: ServerWait }) {
  const [waited, setWaited] = useState(false);
  const [look] = useState(lastLook);
  // When this wait began: on the first render, and again each time the connection goes.
  const [since, setSince] = useState(() => Date.now());
  const [online, setOnline] = useState(server === "connected");
  const finished = useCallback(() => setWaited(false), []);
  if (server === "waking" && !waited) setWaited(true);
  if ((server === "connected") !== online) {
    setOnline(server === "connected");
    if (server !== "connected") setSince(Date.now());
  }
  if (server === "offline") return <OfflineNote />;
  if (server === "connecting") {
    return (
      <p className="online__note loading-inline" role="status">
        <span className="loading-inline__dot" aria-hidden />
        Connecting to the server…
      </p>
    );
  }
  if (server === "waking" || (server === "connected" && waited)) {
    return <WaitPanel kind="server" server={server} look={look} compact note={WAKING} onFinished={finished} since={since} />;
  }
  return null;
}

/**
 * The device has no internet: said at once (not "waking up"), with the one
 * thing that works without it. The page connects by itself when it is back.
 */
export function OfflineNote() {
  return (
    <p className="online__note offline-note" role="status">
      <strong>{OFFLINE.lead}</strong> {OFFLINE.text}{" "}
      <a href={LOCAL} onClick={(event) => followLink(event, LOCAL)}>
        {OFFLINE.local}
      </a>{" "}
      {OFFLINE.localAfter}
    </p>
  );
}

/** The server can't be reached: the page keeps trying, and the player can try at once or play on one screen. */
export function ServerDownScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <LobbyPage>
      <h2 className="lobby__heading">{SERVER_DOWN.title}</h2>
      <p className="online__note problem__text" role="alert">
        {SERVER_DOWN.text}
      </p>
      <div className="problem__ways">
        <button type="button" className="roll-button" onClick={onRetry}>
          Try again
        </button>
      </div>
      <a className="link-button" href={LOCAL}>
        Play on one screen meanwhile →
      </a>
    </LobbyPage>
  );
}

/**
 * Over the waiting room and the game while the connection is lost: the seat is
 * kept, and the page reconnects by itself. Also when the game is out of step
 * with the server, which a reload puts right.
 */
export function ConnectionBanner({ outOfStep = false }: { outOfStep?: boolean }) {
  const connected = useServerConnected();
  return <ConnectionBannerView connected={connected} outOfStep={outOfStep} onRetry={() => retryNow()} onReload={() => window.location.reload()} />;
}

export function ConnectionBannerView({
  connected,
  outOfStep,
  onRetry,
  onReload,
}: {
  connected: boolean;
  outOfStep: boolean;
  onRetry: () => void;
  onReload: () => void;
}) {
  if (outOfStep) {
    return (
      <div className="banner" role="alert">
        This game is out of step with the server. Reload the page to catch up.
        <button type="button" className="secondary-button" onClick={onReload}>
          Reload
        </button>
      </div>
    );
  }
  if (connected) return null;
  return (
    <div className="banner" role="alert">
      Connection to the server lost. Your seat is kept; reconnecting…
      <button type="button" className="secondary-button" onClick={onRetry}>
        Try now
      </button>
    </div>
  );
}

/** This player was taken out of the game: why, and whether to watch the rest or leave. */
export function RemovedNotice({ reason, onWatch, onLeave }: { reason: RemovalReason; onWatch: () => void; onLeave: () => void }) {
  return (
    <div className="dialog-backdrop">
      <div className="dialog removed" role="dialog" aria-modal="true" aria-labelledby="removed-title">
        <h2 id="removed-title">You're out of the game</h2>
        <p>{REMOVED_BECAUSE[reason]}</p>
        <p>Your property went back to the bank. You can watch the rest of the game, or leave.</p>
        <div className="removed__ways">
          <button type="button" className="roll-button" onClick={onWatch}>
            Keep watching
          </button>
          <button type="button" className="secondary-button" onClick={onLeave}>
            Leave the room
          </button>
        </div>
      </div>
    </div>
  );
}

/** What shows instead of a page that crashed: never a blank screen. */
export function CrashScreen() {
  return (
    <LobbyPage>
      <h2 className="lobby__heading">Something went wrong</h2>
      <p className="online__note problem__text" role="alert">
        The page hit a problem it can't show. Reload it: a game you were in comes back (online, your seat is kept; on one screen, the game is saved).
      </p>
      <div className="problem__ways">
        <button type="button" className="roll-button" onClick={() => window.location.reload()}>
          Reload
        </button>
        <a className="secondary-button" href={HOME}>
          Go to the home page
        </a>
      </div>
    </LobbyPage>
  );
}

/** Catches a crash anywhere in the page and shows `CrashScreen` instead. */
export class CrashGuard extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };

  static getDerivedStateFromError(): { crashed: boolean } {
    return { crashed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    return this.state.crashed ? <CrashScreen /> : this.props.children;
  }
}

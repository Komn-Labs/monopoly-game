/**
 * The loading page: a whole page for a wait with nothing else to show. Used
 * while getting back into your game after a reload or a lost connection,
 * where the home page underneath would only confuse. The game appears by
 * itself when it arrives. While the server is too busy to give the seat back,
 * it says so and lets the player go: the home page offers the seat again. In the theme of the last game seen in this browser.
 */
import type { ServerWait } from "../game/problems.js";
import { OfflineNote } from "../screens/ErrorScreens.js";
import { WaitPanel } from "./WaitPanel.js";
import { lastLook } from "./lastLook.js";
import type { WaitKind } from "./waitProgress.js";
import { GAME_NAME } from "../name.js";

export function LoadingScreen({ kind, server, busy = null, onHome }: { kind: WaitKind; server: ServerWait; busy?: string | null; onHome?: () => void }) {
  const look = lastLook();
  return (
    <main className="loading-page" data-look={look}>
      <h1 className="loading-page__title">{GAME_NAME}</h1>
      {busy && (
        <div className="loading-page__busy">
          <p role="status">{busy}</p>
          <button type="button" className="loading__play-toggle" onClick={onHome}>
            Go to the home page
          </button>
          <p>Your seat is still there for a while: the home page offers it again.</p>
        </div>
      )}
      {/* No internet: nothing is being woken, so no street of lots, just what to do. */}
      {server === "offline" ? <OfflineNote /> : <WaitPanel kind={kind} server={server} look={look} />}
    </main>
  );
}

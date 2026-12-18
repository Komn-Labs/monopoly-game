/**
 * The loading page: a whole page for a wait with nothing else to show. Used
 * while getting back into your game after a reload or a lost connection,
 * where the home page underneath would only confuse. The game appears by
 * itself when it arrives. In the theme of the last game seen in this browser.
 */
import type { ServerWait } from "../game/problems.js";
import { WaitPanel } from "./WaitPanel.js";
import { lastLook } from "./lastLook.js";
import type { WaitKind } from "./waitProgress.js";

export function LoadingScreen({ kind, server }: { kind: WaitKind; server: ServerWait }) {
  const look = lastLook();
  return (
    <main className="loading-page" data-look={look}>
      <h1 className="loading-page__title">Board Game</h1>
      <WaitPanel kind={kind} server={server} look={look} />
    </main>
  );
}

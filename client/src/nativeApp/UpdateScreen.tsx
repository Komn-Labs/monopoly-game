import { useCallback, useEffect, useState } from "react";
import { LobbyPage } from "../screens/LobbyPage.js";
import { LOCAL } from "../route.js";
import { GAME_VERSION } from "../socket.js";

const TRIED_KEY = "boardGame.updatedFrom";

/** Whether to update by itself: once for each version, or a new version that doesn't start would be fetched forever. */
export function firstTry(storage: Pick<Storage, "getItem" | "setItem">, version: string): boolean {
  if (storage.getItem(TRIED_KEY) === version) return false;
  storage.setItem(TRIED_KEY, version);
  return true;
}

/** In the app when the server runs other rules: the new game is fetched, and opens by itself. */
export function UpdateScreen() {
  const [failed, setFailed] = useState(false);
  const update = useCallback(() => {
    setFailed(false);
    import("./update.js")
      .then(({ updateGame }) => updateGame())
      .catch((problem) => {
        console.warn("The update failed:", problem);
        setFailed(true);
      });
  }, []);
  useEffect(() => {
    if (firstTry(localStorage, GAME_VERSION)) update();
    else setFailed(true);
  }, [update]);
  return <UpdateView failed={failed} onRetry={update} />;
}

/** The page with its state given (so it can be shown without the app). */
export function UpdateView({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return (
    <LobbyPage>
      <h2 className="lobby__heading">{failed ? "The update didn't work" : "Updating the game…"}</h2>
      <p className="online__note" role="status">
        {failed
          ? "A new version is out, and playing online needs it. Check your internet connection and try again, or install the newest app."
          : "A new version is out. It opens by itself in a moment."}
      </p>
      {failed && (
        <button type="button" className="roll-button" onClick={onRetry}>
          Try again
        </button>
      )}
      <a className="link-button" href={LOCAL}>
        Play on one screen meanwhile →
      </a>
    </LobbyPage>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { firstTry } from "../nativeApp/UpdateScreen.js";
import { LobbyPage } from "../screens/LobbyPage.js";
import { GAME_VERSION } from "../socket.js";
import { updates } from "./useApp.js";

/** Once per tab: another tab that changed already doesn't help this one. Without storage a page can't know that it tried already: then the player presses the button. */
function mayTry(): boolean {
  try {
    return firstTry(sessionStorage, GAME_VERSION);
  } catch {
    return false;
  }
}

/** The server runs other rules, so this page can't play online: the website changes to the new version by itself, once, and comes back to where it was. */
export function NewVersionScreen() {
  const [updating, setUpdating] = useState(true);
  const began = useRef(false);
  const update = useCallback(() => {
    setUpdating(true);
    void updates.update();
  }, []);
  useEffect(() => {
    if (began.current) return;
    began.current = true;
    if (mayTry()) update();
    else setUpdating(false);
  }, [update]);
  return <NewVersionView updating={updating} onUpdate={update} />;
}

/** The page with its state given (so it can be shown without a server). */
export function NewVersionView({ updating, onUpdate }: { updating: boolean; onUpdate: () => void }) {
  return (
    <LobbyPage>
      <h2 className="lobby__heading">{updating ? "Updating the game…" : "A new version is out"}</h2>
      <p className="online__note new-version" role="status">
        {updating ? "A new version is out. It opens by itself in a moment." : "The game has been updated. Get the new version to play with everyone else."}
      </p>
      {!updating && (
        <div className="problem__ways">
          <button type="button" className="roll-button" onClick={onUpdate}>
            Update
          </button>
        </div>
      )}
    </LobbyPage>
  );
}

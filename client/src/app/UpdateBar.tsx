import { useState } from "react";
import { updates, useNewVersion } from "./useApp.js";

/** "A new version is out": over every page but a game, whose player finishes it first (app.css). */
export function UpdateBar() {
  const waiting = useNewVersion();
  const [later, setLater] = useState(false);
  const [updating, setUpdating] = useState(false);
  if (!waiting || later) return null;
  return (
    <UpdateBarView
      updating={updating}
      onUpdate={() => {
        setUpdating(true);
        void updates.update();
      }}
      onLater={() => setLater(true)}
    />
  );
}

/** The bar with its state given (so it can be shown without a new version). */
export function UpdateBarView({ updating, onUpdate, onLater }: { updating: boolean; onUpdate: () => void; onLater: () => void }) {
  return (
    <div className="update-bar" role="status">
      <span>New version</span>
      <button type="button" className="update-bar__go" disabled={updating} onClick={onUpdate}>
        {updating ? "Updating…" : "Update"}
      </button>
      <button type="button" className="update-bar__later" aria-label="Not now" disabled={updating} onClick={onLater}>
        ✕
      </button>
    </div>
  );
}

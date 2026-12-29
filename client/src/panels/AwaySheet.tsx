import { useEffect, useState } from "react";
import type { AwaySummary } from "../game/awaySummary.js";
import { whileSeen } from "../game/whileSeen.js";
import { NotifyHint } from "../app/Notify.js";
import { Sheet } from "./PhoneParts.js";

/**
 * "While you were away" (13.4): what happened in the moves a player missed while their phone was
 * in another app or off the server, and whose turn it is now (with the time left, if it is theirs).
 * Said once; the game is already at where it is now behind it, and goes on: whose turn it is and the time left follow it.
 */
export function AwaySheet({ summary, onClose }: { summary: AwaySummary; onClose: () => void }) {
  const { debts, offers, turn } = summary;
  const lines = [...summary.lines, ...debts];
  return (
    <Sheet title="While you were away" onClose={onClose}>
      <div className="away">
        {lines.length > 0 && (
          <ul className="away__lines">
            {lines.map((line, i) => (
              <li key={`${i}-${line}`}>{line}</li>
            ))}
          </ul>
        )}
        {offers.length > 0 && (
          <section className="away__offers" aria-label="Waiting for your answer">
            <h3>Waiting for your answer</h3>
            <ul className="away__lines">
              {offers.map((offer, i) => (
                <li key={`${i}-${offer}`}>{offer}</li>
              ))}
            </ul>
          </section>
        )}
        <p className={`away__turn ${turn.mine ? "away__turn--mine" : ""}`} role="status">
          {turn.text}
          {turn.until !== null && <SecondsLeft until={turn.until} />}
        </p>
        <button type="button" className="roll-button away__go" onClick={onClose}>
          Back to the game
        </button>
        <NotifyHint />
      </div>
    </Sheet>
  );
}

function SecondsLeft({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => whileSeen(250, () => setNow(Date.now())), []);
  // Read out once with the turn, not every second.
  return (
    <strong role="timer" aria-live="off">
      {" "}
      · {Math.max(0, Math.ceil((until - now) / 1000))} s left
    </strong>
  );
}

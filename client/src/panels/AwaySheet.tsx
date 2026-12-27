import type { AwaySummary } from "../game/awaySummary.js";
import { NotifyHint } from "../app/Notify.js";
import { Sheet } from "./PhoneParts.js";

/**
 * "While you were away" (13.4): what happened in the moves a player missed while their phone was
 * in another app or off the server, and whose turn it is now (with the time left, if it is theirs).
 * Said once; the game is already at where it is now behind it.
 */
export function AwaySheet({ summary, onClose }: { summary: AwaySummary; onClose: () => void }) {
  const { lines, offers, turn } = summary;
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
          {turn.secondsLeft !== null && <strong> · {turn.secondsLeft} s left</strong>}
        </p>
        <button type="button" className="roll-button away__go" onClick={onClose}>
          Back to the game
        </button>
        <NotifyHint />
      </div>
    </Sheet>
  );
}

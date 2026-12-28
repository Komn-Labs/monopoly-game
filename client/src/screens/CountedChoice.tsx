import { useState } from "react";
import { hasAccepted } from "../game/terms.js";
import { browserStorage, counted, countedTeller } from "../socket.js";

/** In the privacy policy: whether the player is counted when they come back, and the way to change it. */
export function CountedChoice() {
  const [answer, setAnswer] = useState(counted.answer);
  const say = (yes: boolean) => {
    counted.say(yes);
    if (!yes) countedTeller.forget();
    setAnswer(counted.answer);
  };
  return (
    <div className="legal__choice" role="group" aria-label="Counting you when you come back">
      <p role="status">
        {answer === "yes"
          ? "We count you when you come back."
          : answer === null && !hasAccepted(browserStorage())
            ? "We don’t count you yet. We do once you agree to the terms before an online game, unless you turn it off here."
            : "We don’t count you when you come back."}
      </p>
      {answer !== "no" && (
        <button type="button" className="dark-button" onClick={() => say(false)}>
          Don’t count me
        </button>
      )}
      {answer !== "yes" && (
        <button type="button" className="dark-button" onClick={() => say(true)}>
          Count me
        </button>
      )}
    </div>
  );
}

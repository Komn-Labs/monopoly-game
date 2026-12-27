import { useState } from "react";
import { counted, countedTeller } from "../socket.js";

/** In the privacy policy: what the player said about being counted when they come back, and the way to change it. */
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
        {answer === "yes" ? "You said yes: we count you when you come back." : answer === "no" ? "You said no: we don’t count you when you come back." : "You haven’t said yes, so we don’t count you when you come back."}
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

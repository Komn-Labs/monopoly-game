import { useEffect, useRef, useState } from "react";
import { useBackToClose } from "../game/useBackToClose.js";
import { LEGAL_TITLES, LegalText } from "./LegalText.js";

interface CountedDialogProps {
  /** null: closed without an answer. */
  onAnswer: (yes: boolean | null) => void;
}

/**
 * Whether we may count this player when they come back (game/counted.ts): once,
 * after the terms and before an online game. Both answers are as easy to give,
 * and look the same; the game goes on after either.
 */
export function CountedDialog({ onAnswer }: CountedDialogProps) {
  const [reading, setReading] = useState(false);
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    box.current?.scrollTo(0, 0);
  }, [reading]);
  const answer = (yes: boolean | null) => {
    onAnswer(yes);
    opener?.focus?.();
  };
  useBackToClose(() => answer(null));
  useBackToClose(() => setReading(false), reading);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (reading) setReading(false);
      else answer(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  return (
    <div className="terms-backdrop">
      <div ref={box} className="terms terms--counted" role="dialog" aria-modal="true" aria-labelledby="counted-title" tabIndex={-1}>
        {reading ? (
          <>
            <h2 id="counted-title">{LEGAL_TITLES.privacy}</h2>
            <LegalText name="privacy" />
            <div className="terms__foot">
              <button type="button" className="dark-button" onClick={() => setReading(false)}>
                Back
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="counted-title">May we count you when you come back?</h2>
            <p>We keep a random number in your browser to see how many players return. It has no name in it. You can play just the same if you say no. If you are under 16, say no or ask a parent first.</p>
            <p>
              You can change this at any time in the{" "}
              <button type="button" className="text-button" onClick={() => setReading(true)}>
                privacy policy
              </button>
              .
            </p>
            <div className="terms__foot terms__foot--two">
              <button type="button" className="dark-button" onClick={() => answer(false)}>
                No, thanks
              </button>
              <button type="button" className="dark-button" onClick={() => answer(true)}>
                Yes, count me
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

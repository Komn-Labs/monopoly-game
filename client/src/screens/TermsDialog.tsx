import { useEffect, useRef, useState } from "react";
import { useBackToClose } from "../game/useBackToClose.js";
import { MIN_AGE } from "../game/terms.js";
import { LEGAL_TITLES, LegalText, type LegalTextName } from "./LegalText.js";

interface TermsDialogProps {
  onAnswer: (accepted: boolean) => void;
  /** Open one of the texts at once (tests). */
  reading?: LegalTextName;
}

/**
 * Before a player's first online game in this browser (SPEC.md Part 2, C5): their
 * age and the terms. Both texts open inside it, so nothing they typed is lost.
 */
export function TermsDialog({ onAnswer, reading: first }: TermsDialogProps) {
  const [reading, setReading] = useState<LegalTextName | null>(first ?? null);
  const [agreed, setAgreed] = useState(false);
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    box.current?.scrollTo(0, 0);
  }, [reading]);
  const answer = (accepted: boolean) => {
    onAnswer(accepted);
    opener?.focus?.();
  };
  useBackToClose(() => answer(false));
  useBackToClose(() => setReading(null), reading !== null);
  // Escape goes one step back: from a text to the question, from the question to the page.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (reading) setReading(null);
      else answer(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  const link = (name: LegalTextName) => (
    <button type="button" className="text-button" onClick={() => setReading(name)}>
      {LEGAL_TITLES[name].toLowerCase()}
    </button>
  );

  return (
    <div className="terms-backdrop">
      <div ref={box} className="terms" role="dialog" aria-modal="true" aria-labelledby="terms-title" tabIndex={-1}>
        {reading ? (
          <>
            <h2 id="terms-title">{LEGAL_TITLES[reading]}</h2>
            <LegalText name={reading} />
            <div className="terms__foot">
              <button type="button" className="dark-button" onClick={() => setReading(null)}>
                Back
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (agreed) answer(true);
            }}
          >
            <h2 id="terms-title">Before you play online</h2>
            <ul>
              <li>You can meet strangers here. Don’t share your real name, address, school or passwords.</li>
              <li>Be kind. Insults, hatred and sexual content aren’t allowed.</li>
              <li>You can block or report anyone from the chat.</li>
            </ul>
            <p>
              Read the {link("terms")} and the {link("privacy")}.
            </p>
            <label className="terms__agree">
              <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
              <span>I am {MIN_AGE} or older, and I accept the terms of use.</span>
            </label>
            <div className="terms__foot">
              <button type="submit" className="big-button" disabled={!agreed}>
                Accept and play
              </button>
              <button type="button" className="text-button" onClick={() => answer(false)}>
                Not now
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

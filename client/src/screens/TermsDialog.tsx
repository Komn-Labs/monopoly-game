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
 * Before a player's first online game in this browser (SPEC.md Part 2, C5): one
 * button agrees to everything the window names. Both texts open inside it, so
 * nothing they typed is lost.
 */
export function TermsDialog({ onAnswer, reading: first }: TermsDialogProps) {
  const [reading, setReading] = useState<LegalTextName | null>(first ?? null);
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
              answer(true);
            }}
          >
            <h2 id="terms-title">Before you play online</h2>
            <ul>
              <li>You can meet strangers here. Don’t share your real name, address, school or passwords.</li>
              <li>Be kind. Insults, hatred and sexual content aren’t allowed.</li>
              <li>You can block or report anyone from the chat.</li>
            </ul>
            <p>To count players who come back, we keep a random number in your browser, with no name in it. You can turn it off in the privacy policy.</p>
            <div className="terms__foot">
              {/* Beside the button, so that nobody can agree without seeing to what. */}
              <p className="terms__agree">
                With “Agree and play” you accept the {link("terms")} and the {link("privacy")}, confirm that you are {MIN_AGE} or older, and agree that we
                count you when you come back.
              </p>
              <button type="submit" className="big-button">
                Agree and play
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

import { useEffect, useRef, useState } from "react";
import type { Question } from "../game/questions.js";
import { useBackToClose } from "../game/useBackToClose.js";

interface QuestionDialogProps {
  question: Question;
  /** A move is playing: the button that does it waits. */
  busy?: boolean;
  onGo: () => void;
  /** The safe answer: nothing happens. */
  onClose: () => void;
}

/**
 * Asks before something that can't be taken back. The safe answer is the
 * main button and has the focus, so a key pressed too quickly never loses a game;
 * Escape and a click outside mean the same.
 */
export function QuestionDialog({ question, busy = false, onGo, onClose }: QuestionDialogProps) {
  // The button that opened this, read before the safe answer takes the focus.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => stay.current?.focus(), []);
  const close = () => {
    onClose();
    opener?.focus?.();
  };

  useBackToClose(close);

  // Heard before any window under this one hears it, so Escape closes only the question.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <div className="dialog-backdrop" onClick={close}>
      <div
        className="dialog removed question"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="question-title"
        aria-describedby="question-text"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="question-title">{question.title}</h2>
        <div className="question__text" id="question-text">
          {question.text.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <div className="removed__ways">
          <button type="button" className="roll-button" ref={stay} onClick={close}>
            {question.stay}
          </button>
          <button type="button" className="secondary-button question__go" disabled={busy} onClick={onGo}>
            {question.go}
          </button>
        </div>
      </div>
    </div>
  );
}

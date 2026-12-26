import { useEffect, useRef, useState } from "react";
import { REPORT_MESSAGES, REPORT_REASONS, type ChatMessage, type ReportReason } from "@game/shared";
import { CONTACT } from "../contact.js";
import type { Stranger } from "../game/blocked.js";
import { useBackToClose } from "../game/useBackToClose.js";
import type { ChatSafety } from "../game/gamePlaying.js";

/** What the window is about: everyone, one person (from a message of theirs, if from one), or reporting them. */
export type SafetyStep =
  | { kind: "people" }
  | { kind: "person"; person: Stranger; message?: ChatMessage }
  | { kind: "report"; person: Stranger; message?: ChatMessage }
  | { kind: "sent"; person: Stranger };

interface SafetyDialogProps {
  safety: ChatSafety;
  start: SafetyStep;
  onClose: () => void;
}

/** Block or report a player (SPEC.md Part 2, C4). Escape and a click outside close it. */
export function SafetyDialog({ safety, start, onClose }: SafetyDialogProps) {
  const [step, setStep] = useState(start);
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  const box = useRef<HTMLDivElement>(null);
  // Each step is read from its top, by the keyboard and a screen reader too.
  useEffect(() => box.current?.focus(), [step.kind]);
  const close = () => {
    onClose();
    opener?.focus?.();
  };
  useBackToClose(close);
  // Heard before the sheet under this window hears it, so Escape closes only this.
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
    <div className="dialog-backdrop safety-backdrop" onClick={close}>
      <div ref={box} className="dialog removed safety" role="dialog" aria-modal="true" aria-labelledby="safety-title" tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        {step.kind === "people" && <People safety={safety} onStep={setStep} onClose={close} />}
        {step.kind === "person" && <Person safety={safety} {...step} onStep={setStep} onClose={close} />}
        {step.kind === "report" && <ReportForm safety={safety} {...step} onStep={setStep} onClose={close} />}
        {step.kind === "sent" && (
          <>
            <h2 id="safety-title">Report sent</h2>
            <p role="status">Thank you. The people who run the game will read it.</p>
            {safety.blocked.has(step.person.id) && <p>You no longer see or hear {step.person.name}.</p>}
            <div className="removed__ways">
              <button type="button" className="roll-button" onClick={close}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface StepProps {
  safety: ChatSafety;
  onStep: (step: SafetyStep) => void;
  onClose: () => void;
}

function People({ safety, onStep, onClose }: StepProps) {
  return (
    <>
      <h2 id="safety-title">Block or report</h2>
      {safety.people.length === 0 ? (
        <p>There is nobody else here. Computer players can’t be blocked.</p>
      ) : (
        <>
          <p>You no longer see or hear a player you block. They aren’t told.</p>
          <ul className="safety__people">
            {safety.people.map((person) => (
              <li key={person.id}>
                <span className="safety__name">{person.name}</span>
                <BlockButton safety={safety} person={person} />
                <button type="button" className="secondary-button" aria-label={`Report ${person.name}`} onClick={() => onStep({ kind: "report", person })}>
                  Report
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="removed__ways">
        <button type="button" className="roll-button" onClick={onClose}>
          Close
        </button>
      </div>
    </>
  );
}

function BlockButton({ safety, person, onDone }: { safety: ChatSafety; person: Stranger; onDone?: () => void }) {
  const blocked = safety.blocked.has(person.id);
  return (
    <button
      type="button"
      className="secondary-button"
      onClick={() => {
        safety.setBlocked(person.id, !blocked);
        onDone?.();
      }}
      aria-label={`${blocked ? "Unblock" : "Block"} ${person.name}`}
    >
      {blocked ? "Unblock" : "Block"}
      {onDone && ` ${person.name}`}
    </button>
  );
}

const Quote = ({ message }: { message: ChatMessage }) => <blockquote className="safety__quote">{message.voice ? "Voice message" : message.text}</blockquote>;

function Person({ safety, person, message, onStep, onClose }: StepProps & { person: Stranger; message?: ChatMessage }) {
  return (
    <>
      <h2 id="safety-title">{person.name}</h2>
      {message && <Quote message={message} />}
      <p>You no longer see or hear a player you block. They aren’t told.</p>
      <div className="safety__choices">
        <BlockButton safety={safety} person={person} onDone={onClose} />
        <button type="button" className="secondary-button" onClick={() => onStep({ kind: "report", person, message })}>
          {message ? "Report this message" : `Report ${person.name}`}
        </button>
        <button type="button" className="secondary-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </>
  );
}

/** The report didn't arrive: why, and the way that needs no server of ours. */
export const NotSent = ({ why }: { why: string }) => (
  <p className="chat__problem safety__problem" role="alert">
    {why}. If it can’t wait, write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
  </p>
);

function ReportForm({ safety, person, message, onStep, onClose }: StepProps & { person: Stranger; message?: ChatMessage }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [block, setBlock] = useState(true);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const blocked = safety.blocked.has(person.id);

  const send = async () => {
    if (!reason || sending) return;
    setSending(true);
    setProblem(null);
    // Blocking doesn't wait for the report, or depend on it.
    if (block) safety.setBlocked(person.id, true);
    const why = await safety.report({ playerId: person.id, reason, messageId: message?.id });
    setSending(false);
    if (why === null) onStep({ kind: "sent", person });
    else setProblem(why);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <h2 id="safety-title">Report {person.name}</h2>
      {message && <Quote message={message} />}
      <fieldset className="safety__reasons">
        <legend>What is wrong?</legend>
        {(Object.keys(REPORT_REASONS) as ReportReason[]).map((id) => (
          <label key={id}>
            <input type="radio" name="report-reason" checked={reason === id} onChange={() => setReason(id)} />
            {REPORT_REASONS[id]}
          </label>
        ))}
      </fieldset>
      {!blocked && (
        <label className="safety__also">
          <input type="checkbox" checked={block} onChange={(event) => setBlock(event.target.checked)} />
          Block {person.name} too
        </label>
      )}
      <p className="safety__note">
        We send the room code, both your names and their last {REPORT_MESSAGES} written messages to the people who run the game. {person.name} isn’t told.
      </p>
      <div className="removed__ways">
        {problem && <NotSent why={problem} />}
        <button type="submit" className="roll-button" disabled={!reason || sending}>
          {sending ? "Sending…" : "Send report"}
        </button>
        <button type="button" className="secondary-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

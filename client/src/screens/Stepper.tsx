import { useRef, useState } from "react";

interface StepperProps {
  /** What is being changed, for screen readers: "Starting cash". */
  label: string;
  /** The values to step through, in order. */
  choices: readonly number[];
  value: number;
  format?: (value: number) => string;
  /** Resolves when the change is through, or refused. */
  onPick: (value: number) => Promise<void>;
}

/**
 * − and + around a value. The value lives on the server, which takes a moment
 * to answer: until then the value just asked for is shown, so quick presses
 * count on from each other. Once the last one is answered, the server's shows.
 */
export function Stepper({ label, choices, value, format = String, onPick }: StepperProps) {
  const [asked, setAsked] = useState<number | null>(null);
  const requests = useRef(0);
  const shown = asked ?? value;
  const at = choices.indexOf(shown);

  const pick = async (next: number) => {
    const request = ++requests.current;
    setAsked(next);
    try {
      await onPick(next);
    } finally {
      if (request === requests.current) setAsked(null);
    }
  };

  return (
    <StepperView
      label={label}
      text={format(shown)}
      less={at > 0 ? () => void pick(choices[at - 1]!) : null}
      more={at < choices.length - 1 ? () => void pick(choices[at + 1]!) : null}
    />
  );
}

/** The stepper as shown; null where there is nothing further that way. */
export function StepperView({ label, text, less, more }: { label: string; text: string; less: (() => void) | null; more: (() => void) | null }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: less`} disabled={!less} onClick={less ?? undefined}>
        −
      </button>
      <output>{text}</output>
      <button type="button" aria-label={`${label}: more`} disabled={!more} onClick={more ?? undefined}>
        +
      </button>
    </span>
  );
}

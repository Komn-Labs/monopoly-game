import { useState } from "react";
import { taxInfoLines } from "./actionLabels.js";

/**
 * An ⓘ button on the Income Tax choice that explains how the percent is
 * worked out, without saying the amount: the player judges from what they
 * remember receiving.
 */
export function TaxInfo({ flat, rate }: { flat: number; rate: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tax-info">
      <button
        type="button"
        className="tax-info__button"
        aria-expanded={open}
        aria-controls="tax-info-panel"
        onClick={() => setOpen(!open)}
      >
        <span className="tax-info__icon" aria-hidden>
          i
        </span>
        How is {rate}% worked out?
      </button>
      {open && (
        <ul className="tax-info__panel" id="tax-info-panel">
          {taxInfoLines(flat, rate).map((line) => (
            <li key={line.icon}>
              <span aria-hidden>{line.icon}</span> {line.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

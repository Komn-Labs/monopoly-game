import { useLayoutEffect, useRef } from "react";
import type { Account } from "@game/shared";
import type { Effect, MoneyEffect } from "./effects.js";
import { formatMoney } from "./format.js";

/**
 * Money on its way: for each payment a note flies from the payer to the
 * receiver. The places are the elements marked `data-money`: a player's cash,
 * the board's title (the bank) and the Holiday tile (the pot).
 */
export function MoneyLayer({ effects }: { effects: Effect[] }) {
  return (
    <div className="money-layer" aria-hidden>
      {effects.map((effect) => (effect.kind === "money" ? <Flight key={effect.id} effect={effect} /> : null))}
    </div>
  );
}

/** The middle of the place an account is shown, or null if it isn't on screen. */
function placeOf(account: Account): { x: number; y: number } | null {
  const element = document.querySelector(`[data-money="${account}"]`);
  if (!element) return null;
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function Flight({ effect }: { effect: MoneyEffect }) {
  const note = useRef<HTMLSpanElement>(null);

  // Measured once, as the payment plays.
  useLayoutEffect(() => {
    const from = placeOf(effect.from);
    const to = placeOf(effect.to);
    const element = note.current;
    if (!element || !from || !to) return;
    element.style.setProperty("--from-x", `${from.x}px`);
    element.style.setProperty("--from-y", `${from.y}px`);
    element.style.setProperty("--to-x", `${to.x}px`);
    element.style.setProperty("--to-y", `${to.y}px`);
    element.classList.add("money-note--flying");
  }, [effect.from, effect.to]);

  return (
    <span ref={note} className="money-note">
      {formatMoney(effect.amount)}
    </span>
  );
}

import { useState, type CSSProperties } from "react";

const COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#f97316", "#a855f7", "#eab308"];

/** Paper falling once over the page. Hidden when the computer asks for less motion (see the styles). */
export function Confetti() {
  // For show only, so the browser's own random numbers will do.
  const [pieces] = useState(() =>
    Array.from({ length: 90 }, (_, i) => ({
      left: `${Math.random() * 100}%`,
      animationDelay: `${Math.random() * 1.2}s`,
      animationDuration: `${2.4 + Math.random() * 2}s`,
      background: COLORS[i % COLORS.length],
    })),
  );
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((style, i) => (
        <span key={i} style={style as CSSProperties} />
      ))}
    </div>
  );
}

/**
 * The loading page's panel: what is being waited for, how far it has got, and
 * something to do meanwhile.
 *
 *   - A street of ten lots is the progress bar: each lot gets a house as the wait goes on. It keeps moving, and fills
 *     when the wait is over (waitProgress.ts).
 *   - The steps, in the theme's words, with the one going on now; the time
 *     waited and what to expect; a tip about the rules.
 *   - "Lap the block", a little game with the real dice (LapTheBlock.tsx).
 *
 * `compact` is for a page that stays usable while it waits (home and invite
 * pages): the game is folded away until asked for.
 */
import { useEffect, useState, type CSSProperties } from "react";
import type { ThemeId } from "@game/shared";
import type { PanelWait } from "../game/problems.js";
import { whileSeen } from "../game/whileSeen.js";
import { LapTheBlock } from "./LapTheBlock.js";
import { LOADING_TIPS, tipAt } from "./loadingTips.js";
import { currentStep, waitProgress, waitSteps, waitTimeNote, type WaitKind } from "./waitProgress.js";

const LOTS = 10;

/** Milliseconds since `since` (or since the component first showed), updated a few times a second. */
function useElapsed(since?: number): number {
  const [shown] = useState(() => Date.now());
  const started = since ?? shown;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => whileSeen(250, () => setNow(Date.now())), []);
  return now - started;
}

const TITLES: Record<ThemeId, Record<WaitKind, string>> = {
  city: { server: "The city is waking up", rejoin: "Getting back to your game" },
  lastEncore: { server: "The band is tuning up", rejoin: "Getting back to your game" },
  kingdom: { server: "The kingdom is waking up", rejoin: "Getting back to your game" },
};

/** The street of lots that fills as the wait goes on. */
export function Street({ progress, label, valueText }: { progress: number; label: string; valueText: string }) {
  const built = progress * LOTS;
  return (
    <div
      className="street"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 20) * 5}
      aria-valuetext={valueText}
    >
      {Array.from({ length: LOTS }, (_, lot) => {
        const share = Math.min(1, Math.max(0, built - lot));
        return (
          <span
            key={lot}
            className={`street__lot ${share >= 1 ? "street__lot--built" : ""}`}
            style={{ "--share": share.toFixed(3), "--lot-index": lot } as CSSProperties}
          >
            <span className="street__house" />
          </span>
        );
      })}
    </div>
  );
}

/** How long a compact panel says the wait is over before it folds away (unless its game is being played). */
export const DONE_SHOWN_MS = 4000;

interface WaitPanelProps {
  kind: WaitKind;
  server: PanelWait;
  look: ThemeId;
  /** Folded game, for a page that stays usable while it waits. */
  compact?: boolean;
  /** A line under the title: what the page can do meanwhile. */
  note?: string;
  /** A compact panel is done with: the wait is over, and it was shown for a moment or closed. */
  onFinished?: () => void;
  /** When the wait began (Date.now()), if before the panel showed: the page waits a moment before showing it. */
  since?: number;
}

export function WaitPanel({ kind, server, look, compact = false, note, onFinished, since }: WaitPanelProps) {
  const elapsed = useElapsed(since);
  const [firstTip] = useState(() => Math.floor(Math.random() * LOADING_TIPS.length));
  const [playing, setPlaying] = useState(!compact);
  const steps = waitSteps(look, kind);
  const step = currentStep(server);
  const progress = waitProgress(server, kind, elapsed);
  const done = server === "connected" && kind === "server";
  const now = steps[Math.min(step, steps.length - 1)]!;

  // Over: a moment to see it, then out of the way, unless the game is being played.
  useEffect(() => {
    if (!done || !compact || playing || !onFinished) return;
    const timer = setTimeout(onFinished, DONE_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [done, compact, playing, onFinished]);

  return (
    <section className={`loading ${compact ? "loading--compact" : ""}`} data-look={look} aria-labelledby="loading-title">
      <div className="loading__head">
        <h2 id="loading-title" className="loading__title">
          {done ? now.label : TITLES[look][kind]}
        </h2>
        <p className="loading__time">{waitTimeNote(server, elapsed)}</p>
      </div>
      {note && !done && <p className="loading__note">{note}</p>}

      <Street progress={progress} label={TITLES[look][kind]} valueText={now.label} />

      <ol className="loading__steps">
        {steps.map((s, i) => {
          const state = i < step || done ? "done" : i === step ? "now" : "later";
          return (
            <li key={s.label} className={`loading__step loading__step--${state}`} aria-current={state === "now" ? "step" : undefined}>
              <span className="loading__mark" aria-hidden />
              {s.label}
            </li>
          );
        })}
      </ol>
      {/* Read out when the step changes, not every second. */}
      <p className="loading__now" role="status">
        {done ? "The game server is ready." : `${now.label}${now.detail ? `. ${now.detail}` : "…"}`}
      </p>

      {!done && (
        <p className="loading__tip">
          <span className="loading__tip-label">Tip</span> {tipAt(firstTip, elapsed)}
        </p>
      )}

      {compact && !done && (
        <button type="button" className="loading__play-toggle" aria-expanded={playing} onClick={() => setPlaying((open) => !open)}>
          {playing ? "Hide the game" : "Play while you wait"}
        </button>
      )}
      {compact && done && onFinished && (
        <button type="button" className="loading__play-toggle" onClick={onFinished}>
          {playing ? "Close the game" : "Close"}
        </button>
      )}
      {playing && <LapTheBlock look={look} />}
    </section>
  );
}

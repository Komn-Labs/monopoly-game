import { useEffect } from "react";
import { getCurrentPlayer, type TurnActionType, type GameState } from "@game/shared";
import { actionLabel, nextStep, shortcutAction } from "./actionLabels.js";
import { JailControls } from "./JailControls.js";

interface ActionBarProps {
  /** The engine's state (the truth). */
  state: GameState;
  /** From `availableActions`; empty while events play. */
  available: TurnActionType[];
  busy: boolean;
  rolling: boolean;
  /** A card is on screen, waiting to be read. */
  readingCard: boolean;
  /** Another dialog (Buy, tile details, card) is open: no buttons or shortcut here. */
  dialogOpen: boolean;
  /** The current player's colour, from the view (it follows the animation). */
  color: string | undefined;
  onAct: (type: TurnActionType) => void;
  /** The current player can build, sell or mortgage something now. */
  canManage: boolean;
  onManage: () => void;
}

/**
 * What the current player can do now: one button per allowed action, the jail
 * choices, or what is happening while events play, plus a line saying what
 * comes next. Space takes the main action (roll or end turn).
 */
export function ActionBar({
  state,
  available,
  busy,
  rolling,
  readingCard,
  dialogOpen,
  color,
  onAct,
  canManage,
  onManage,
}: ActionBarProps) {
  const shortcut = busy || dialogOpen ? null : shortcutAction(state, available);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      // Space on a focused button, link, tile or text box keeps its usual meaning.
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select, [role='button']")) return;
      event.preventDefault();
      onAct(shortcut);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut, onAct]);

  if (busy) {
    return (
      <div className="action-bar">
        <div className="actions">
          <button className="roll-button" disabled style={{ background: color }}>
            {rolling ? "Rolling…" : readingCard ? "Reading the card…" : "Moving…"}
          </button>
        </div>
      </div>
    );
  }

  // The Buy dialog has its own buttons.
  if (state.turn.stage.type === "awaitingBuyDecision") return <div className="action-bar" />;

  const manage = canManage && (
    <button className="secondary-button manage-button" onClick={onManage}>
      <span aria-hidden>🏠 </span>Manage properties
    </button>
  );

  if (state.turn.stage.type === "awaitingRoll" && getCurrentPlayer(state).inJail) {
    return (
      <div className="action-bar">
        <JailControls state={state} available={available} onAct={onAct} />
        {manage}
      </div>
    );
  }

  return (
    <div className="action-bar">
      <div className="actions">
        {available.map((type) => (
          <button key={type} className="roll-button" style={{ background: color }} onClick={() => onAct(type)}>
            {actionLabel(type, state)}
            {type === shortcut && (
              <kbd className="shortcut" title="Shortcut: Space">
                Space
              </kbd>
            )}
          </button>
        ))}
      </div>
      {manage}
      <p className="next-step" aria-live="polite">
        {nextStep(state)}
      </p>
    </div>
  );
}

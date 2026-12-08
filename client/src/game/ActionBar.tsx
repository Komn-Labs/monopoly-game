import { useEffect } from "react";
import { getCurrentPlayer, mustPayFirst, taxChoices, type TurnActionType, type GameState } from "@game/shared";
import { actionLabel, nextStep, shortcutAction } from "./actionLabels.js";
import { bankruptcyQuestion } from "./debtText.js";
import { JailControls } from "./JailControls.js";
import { TaxInfo } from "./TaxInfo.js";

interface ActionBarProps {
  /** The engine's state (the truth). */
  state: GameState;
  /** From `availableActions`; empty while events play. */
  available: TurnActionType[];
  busy: boolean;
  rolling: boolean;
  /** A card is on screen, waiting to be read. */
  readingCard: boolean;
  /** The police van is fetching a player from the Go to Jail tile. */
  policeComing?: boolean;
  /** Another dialog (Buy, tile details, card) is open: no buttons or shortcut here. */
  dialogOpen: boolean;
  /** The current player's colour, from the view (it follows the animation). */
  color: string | undefined;
  onAct: (type: TurnActionType) => void;
}

/**
 * What the current player can do now: one button per allowed action, the jail
 * choices, or what is happening while events play, plus a line saying what
 * comes next. Space takes the main action (roll or end turn). Declaring
 * bankruptcy is a quiet link under them, and asks first.
 */
export function ActionBar({
  state,
  available,
  busy,
  rolling,
  readingCard,
  policeComing = false,
  dialogOpen,
  color,
  onAct,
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
            {rolling ? "Rolling…" : readingCard ? "Reading the card…" : policeComing ? "🚨 Police on the way…" : "Moving…"}
          </button>
        </div>
      </div>
    );
  }

  // A debtor must raise money first: there are no buttons here, only what to do.
  const paying = mustPayFirst(state, getCurrentPlayer(state).id);

  // The Buy dialog has its own buttons.
  if (state.turn.stage.type === "awaitingBuyDecision" && !paying) return <div className="action-bar" />;

  const bankruptcy = available.includes("declareBankruptcy") && (
    <button
      type="button"
      className="link-button bankrupt-link"
      onClick={() => {
        if (window.confirm(bankruptcyQuestion(state, getCurrentPlayer(state).id))) onAct("declareBankruptcy");
      }}
    >
      {actionLabel("declareBankruptcy", state)}
    </button>
  );

  if (state.turn.stage.type === "awaitingRoll" && getCurrentPlayer(state).inJail && !paying) {
    return (
      <div className="action-bar">
        <JailControls state={state} available={available} onAct={onAct} />
        {bankruptcy}
      </div>
    );
  }

  const tax = taxChoices(state, getCurrentPlayer(state));
  return (
    <div className="action-bar">
      <div className="actions">
        {available.filter((type) => type !== "declareBankruptcy").map((type) => (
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
      {tax && !paying && <TaxInfo flat={tax.flat} rate={tax.rate} />}
      <p className="next-step" aria-live="polite">
        {nextStep(state)}
      </p>
      {bankruptcy}
    </div>
  );
}

import { useEffect, useState } from "react";
import { actionRejection, getCurrentPlayer, mustPayFirst, taxChoices, type TurnActionType, type GameState } from "@game/shared";
import { actionLabel, blockedByDebt, nextStep, shortcutAction } from "./actionLabels.js";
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
  /** A faded button was pressed: the player owes. Draw their eye to the money. */
  onBlocked: () => void;
  /** Above 0 once a faded button was pressed, going up with each press. */
  nudge: number;
  /** Once the game is over: opens the results again. */
  onShowResults?: () => void;
  /** Online, the name of the player on turn when it isn't this screen's player: no buttons, just a wait. */
  waitingFor?: string | null;
}

/**
 * What the current player can do now: one button per allowed action, the jail
 * choices, or what is happening while events play, plus a line saying what
 * comes next. Space takes the main action (roll or end turn). Declaring
 * bankruptcy is a quiet link under them, and asks first. A player who owes
 * sees the buttons their debt holds back, faded: pressing one (or Space) plays
 * nothing and points at the money.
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
  onBlocked,
  nudge,
  onShowResults,
  waitingFor = null,
}: ActionBarProps) {
  const watching = waitingFor !== null;
  const shortcut = busy || dialogOpen || watching ? null : shortcutAction(state, available);
  const blocked = busy || watching ? [] : blockedByDebt(state, available);
  const blockedShortcut = busy || dialogOpen || watching ? null : shortcutAction(state, blocked);
  // The state in which bankruptcy was asked for too early, to say why until something changes.
  const [askedTooEarly, setAskedTooEarly] = useState<GameState | null>(null);

  useEffect(() => {
    if (!shortcut && !blockedShortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      // Space on a focused button, link, tile or text box keeps its usual meaning.
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select, [role='button']")) return;
      event.preventDefault();
      if (shortcut) onAct(shortcut);
      else onBlocked();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut, blockedShortcut, onAct, onBlocked]);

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

  const player = getCurrentPlayer(state);
  if (state.status === "finished") {
    return (
      <div className="action-bar">
        <p className="next-step">{nextStep(state)}</p>
        {onShowResults && (
          <button type="button" className="roll-button" style={{ background: color }} onClick={onShowResults}>
            Show results
          </button>
        )}
      </div>
    );
  }

  if (watching) {
    return (
      <div className="action-bar">
        <p className="next-step">Waiting for {waitingFor}…</p>
      </div>
    );
  }

  // A debtor must raise money first.
  const paying = mustPayFirst(state, player.id);

  // The Buy dialog has its own buttons.
  if (state.turn.stage.type === "awaitingBuyDecision") return <div className="action-bar" />;

  // Bankruptcy is a link that asks first. Owing a player, it shows faded until it is allowed.
  const mayLeave = available.includes("declareBankruptcy");
  const tooEarly = paying && !mayLeave ? actionRejection(state, player.id, { type: "declareBankruptcy" }) : null;
  const bankruptcy = (mayLeave || tooEarly) && (
    <button
      type="button"
      className={`link-button bankrupt-link ${mayLeave ? "" : "bankrupt-link--blocked"}`}
      aria-disabled={!mayLeave}
      onClick={() => {
        if (!mayLeave) {
          setAskedTooEarly(state);
          onBlocked();
        } else if (window.confirm(bankruptcyQuestion(state, player.id))) onAct("declareBankruptcy");
      }}
    >
      {actionLabel("declareBankruptcy", state)}
    </button>
  );

  if (state.turn.stage.type === "awaitingRoll" && player.inJail && !paying) {
    return (
      <div className="action-bar">
        <JailControls state={state} available={available} onAct={onAct} />
        {bankruptcy}
      </div>
    );
  }

  const tax = taxChoices(state, player);
  return (
    <div className="action-bar">
      <div className="actions">
        {blocked.map((type) => (
          <button
            key={type}
            type="button"
            className="roll-button roll-button--blocked"
            style={{ background: color }}
            aria-disabled="true"
            onClick={onBlocked}
          >
            {actionLabel(type, state)}
          </button>
        ))}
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
      {/* A new key on each press, so the line is announced and moves again. */}
      <p
        key={nudge}
        className={`next-step ${paying ? "next-step--owing" : ""} ${nudge > 0 ? "next-step--nudge" : ""}`}
        role={nudge > 0 ? "alert" : undefined}
        aria-live={nudge > 0 ? undefined : "polite"}
      >
        {nextStep(state)}
      </p>
      {bankruptcy}
      {tooEarly && askedTooEarly === state && (
        <p className="jail-panel__reason" role="alert">
          {tooEarly.reason}
        </p>
      )}
    </div>
  );
}

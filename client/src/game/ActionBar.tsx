import { useEffect } from "react";
import { getCurrentPlayer, mustPayFirst, taxChoices, type TurnActionType, type GameState } from "@game/shared";
import { actionLabel, blockedByDebt, nextStep, shortcutAction } from "./actionLabels.js";
import { JailControls } from "./JailControls.js";
import { TaxInfo } from "./TaxInfo.js";
import { useLook } from "../themes/ThemeRoot.js";
import { PhoneIcon } from "../panels/PhoneParts.js";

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
  /** Online, when it isn't this screen's player's turn: the line shown instead of buttons. */
  waiting?: string | null;
  /** Online, the connection is lost: the buttons show faded until it is back. */
  offline?: boolean;
  /**
   * On a phone: nothing shows while the dice roll and the piece moves, the
   * roll button says "Tap to roll" with a hand (the dice themselves roll at a
   * tap), there is no key to press, and no End turn: the turn passes by itself
   * (GameScreen). A line says what to do only while the player owes.
   */
  phone?: boolean;
}

/**
 * What the current player can do now: one button per allowed action, the jail
 * choices, or what is happening while events play, plus a line saying what
 * comes next. Space takes the main action (roll or end turn). Declaring
 * bankruptcy stands over the players (panels/GameMenu.tsx). A player who owes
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
  waiting = null,
  offline = false,
  phone = false,
}: ActionBarProps) {
  const look = useLook();
  const watching = waiting !== null;
  const shortcut = busy || dialogOpen || watching || offline ? null : shortcutAction(state, available);
  const blocked = busy || watching ? [] : blockedByDebt(state, available);
  const blockedShortcut = busy || dialogOpen || watching || offline ? null : shortcutAction(state, blocked);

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

  // `data-busy` says that events still play, also where nothing shows it (a phone); the browser check reads it.
  if (busy) {
    if (phone) return <div className="action-bar" data-busy="" />;
    return (
      <div className="action-bar" data-busy="">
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
        <p className="next-step">{waiting}</p>
      </div>
    );
  }

  // A debtor must raise money first.
  const paying = mustPayFirst(state, player.id);

  // The Buy dialog has its own buttons, and so has the Income Tax card of a theme with pictures.
  const { type: stage } = state.turn.stage;
  if (stage === "awaitingBuyDecision" || (look && stage === "awaitingTaxChoice")) return <div className="action-bar" />;

  if (state.turn.stage.type === "awaitingRoll" && player.inJail && !paying) {
    return (
      <div className="action-bar">
        <JailControls state={state} available={available} offline={offline} onAct={onAct} />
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
            disabled={offline}
            className="roll-button roll-button--blocked"
            style={{ background: color }}
            aria-disabled="true"
            onClick={onBlocked}
          >
            {actionLabel(type, state)}
          </button>
        ))}
        {available.filter((type) => type !== "declareBankruptcy" && !(phone && type === "endTurn")).map((type) => (
          <button
            key={type}
            className={`roll-button ${phone && type === "roll" ? "roll-button--tap" : ""}`}
            disabled={offline}
            style={phone && type === "roll" ? undefined : { background: color }}
            onClick={() => onAct(type)}
          >
            {phone && type === "roll" ? (
              <>
                <PhoneIcon name="tap" />
                Tap to roll
              </>
            ) : (
              actionLabel(type, state)
            )}
            {type === shortcut && !phone && (
              <kbd className="shortcut" title="Shortcut: Space">
                Space
              </kbd>
            )}
          </button>
        ))}
      </div>
      {tax && !paying && <TaxInfo flat={tax.flat} rate={tax.rate} />}
      {/* A new key on each press, so the line is announced and moves again. On a phone only a debt needs words. */}
      {(!phone || paying) && (
        <p
          key={nudge}
          className={`next-step ${paying ? "next-step--owing" : ""} ${nudge > 0 ? "next-step--nudge" : ""}`}
          role={nudge > 0 ? "alert" : undefined}
          aria-live={nudge > 0 ? undefined : "polite"}
        >
          {nextStep(state)}
        </p>
      )}
    </div>
  );
}

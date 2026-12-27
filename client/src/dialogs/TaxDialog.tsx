import { useEffect, useRef } from "react";
import { BOARD, getCurrentPlayer, taxChoices, tileName, type GameState, type TurnActionType } from "@game/shared";
import { actionLabel } from "../game/actionLabels.js";
import { formatMoney } from "../game/format.js";
import { TaxCard } from "./TaxCard.js";

interface TaxDialogProps {
  /** The engine's state, waiting for the player to choose how to pay. */
  state: GameState;
  available: TurnActionType[];
  /** Online, the connection is lost: the buttons wait until it is back. */
  offline?: boolean;
  onAct: (type: TurnActionType) => void;
}

/**
 * Income Tax: one card with both ways to pay on it.
 * It never says what the percent comes to, or how that is worked out (the
 * owner, 20 December 2026): the player judges from what they remember.
 */
export function TaxDialog({ state, available, offline = false, onAct }: TaxDialogProps) {
  // The focus goes to the card, not to a button: a space or Enter too many must not choose.
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  const player = getCurrentPlayer(state);
  const { stage } = state.turn;
  const tile = stage.type === "awaitingTaxChoice" ? BOARD[stage.tileIndex] : undefined;
  const choices = taxChoices(state, player);
  if (tile?.type !== "tax" || !choices) return null;

  return (
    <div className="dialog-backdrop">
      <div
        ref={dialog}
        tabIndex={-1}
        className="dialog dialog--card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tax-dialog-title"
        aria-describedby="tax-dialog-who tax-dialog-text"
      >
        <p className="spoken" id="tax-dialog-who">
          <strong>{player.name}</strong>, choose how to pay.
        </p>
        <TaxCard
          name={tileName(state, tile.index)}
          titleId="tax-dialog-title"
          foot={available
            .filter((type) => type === "payTaxFlat" || type === "payTaxPercent")
            .map((type) => (
              <button key={type} type="button" className="roll-button" disabled={offline} onClick={() => onAct(type)}>
                {actionLabel(type, state)}
              </button>
            ))}
        >
          <p id="tax-dialog-text">
            Pay {formatMoney(choices.flat)} or {choices.rate}% of the money you received since your last turn.
          </p>
          <p className="tax-card__asks">Which costs less?</p>
        </TaxCard>
      </div>
    </div>
  );
}

import { BOARD, actionRejection, getCurrentPlayer, isOwnable, type TurnActionType, type GameState } from "@game/shared";
import { actionLabel } from "../game/actionLabels.js";
import { formatMoney } from "../game/format.js";
import { TileCard } from "./TileCard.js";
import { PlayerToken } from "../board/AnimalToken.js";

interface BuyDialogProps {
  /** The engine's state, waiting for a buy decision. */
  state: GameState;
  available: TurnActionType[];
  onAct: (type: TurnActionType) => void;
}

/**
 * Buy or decline the tile the current player landed on. Which buttons work
 * comes from `available`; when Buy doesn't, the engine says why.
 */
export function BuyDialog({ state, available, onAct }: BuyDialogProps) {
  const { stage } = state.turn;
  const tile = stage.type === "awaitingBuyDecision" ? BOARD[stage.tileIndex] : undefined;
  if (!tile || !isOwnable(tile)) return null;

  const player = getCurrentPlayer(state);
  const canBuy = available.includes("buy");
  const canDecline = available.includes("decline");
  const whyNot = canBuy ? null : actionRejection(state, player.id, { type: "buy" })?.reason;

  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog--tile" role="dialog" aria-modal="true" aria-labelledby="buy-dialog-title">
        <p className="dialog__lead">
          <PlayerToken color={player.color} className="turn__dot" />
          <span>
            <strong>{player.name}</strong>, buy this? You have {formatMoney(player.cash)}.
          </span>
        </p>

        <TileCard tile={tile} settings={state.settings} titleId="buy-dialog-title" />

        {whyNot && (
          <p className="dialog__reason" role="note">
            {whyNot}
          </p>
        )}

        <div className="dialog__actions">
          <button
            className="roll-button"
            style={{ background: player.color }}
            disabled={!canBuy}
            autoFocus={canBuy}
            onClick={() => onAct("buy")}
          >
            Buy for {formatMoney(tile.price)}
          </button>
          <button className="secondary-button" disabled={!canDecline} autoFocus={!canBuy} onClick={() => onAct("decline")}>
            {actionLabel("decline", state)}
          </button>
        </div>
      </div>
    </div>
  );
}

import { BOARD, actionRejection, getCurrentPlayer, isOwnable, type TurnActionType, type GameState } from "@game/shared";
import { actionLabel } from "../game/actionLabels.js";
import { formatMoney } from "../game/format.js";
import { CardPlayer } from "./CardCorner.js";
import { PlaceCard } from "./PlaceCard.js";
import { TileCard } from "./TileCard.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { useLook } from "../themes/ThemeRoot.js";

interface BuyDialogProps {
  /** The engine's state, waiting for a buy decision. */
  state: GameState;
  available: TurnActionType[];
  onAct: (type: TurnActionType) => void;
}

/**
 * The card someone else is deciding to buy, for the other players: the same
 * one, with who decides in place of the buttons. There is nothing to press, and
 * it leaves the keyboard alone (they may be writing in the chat).
 */
export function WatchedSale({ state, tileIndex }: { state: GameState; tileIndex: number }) {
  const look = useLook();
  const tile = BOARD[tileIndex];
  if (!look || !tile || !isOwnable(tile)) return null;
  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog--card" role="group" aria-labelledby="watched-sale-title">
        <PlaceCard
          tile={tile}
          settings={state.settings}
          titleId="watched-sale-title"
          currentRow={null}
          mortgaged={false}
          top={<CardPlayer look={look} player={getCurrentPlayer(state)} doing="is deciding" />}
        />
      </div>
    </div>
  );
}

/**
 * Buy or decline the tile the current player landed on. Which buttons work
 * comes from `available`; when Buy doesn't, the engine says why.
 */
export function BuyDialog({ state, available, onAct }: BuyDialogProps) {
  const look = useLook();
  const { stage } = state.turn;
  const tile = stage.type === "awaitingBuyDecision" ? BOARD[stage.tileIndex] : undefined;
  if (!tile || !isOwnable(tile)) return null;

  const player = getCurrentPlayer(state);
  const canBuy = available.includes("buy");
  const canDecline = available.includes("decline");
  const whyNot = canBuy ? null : actionRejection(state, player.id, { type: "buy" })?.reason;

  const asks = (
    <>
      <strong>{player.name}</strong>, buy this? You have {formatMoney(player.cash)}.
    </>
  );

  // A theme with pictures: the buttons are part of the card. Whose turn it is, and their money, is beside the board.
  if (look) {
    return (
      <div className="dialog-backdrop">
        <div className="dialog dialog--card" role="dialog" aria-modal="true" aria-labelledby="buy-dialog-title" aria-describedby="buy-dialog-asks">
          <p className="spoken" id="buy-dialog-asks">
            {asks}
          </p>
          <PlaceCard
            tile={tile}
            settings={state.settings}
            titleId="buy-dialog-title"
            currentRow={null}
            mortgaged={false}
            foot={
              <>
                <button className="roll-button" disabled={!canBuy} autoFocus={canBuy} onClick={() => onAct("buy")}>
                  Buy for {formatMoney(tile.price)}
                </button>
                <button className="secondary-button" disabled={!canDecline} autoFocus={!canBuy} onClick={() => onAct("decline")}>
                  {state.settings.auctions ? <>{look.icon("auction")} Auction</> : actionLabel("decline", state)}
                </button>
              </>
            }
          />
          {whyNot && (
            <p className="dialog__reason" role="note">
              {whyNot}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="dialog-backdrop">
      <div className="dialog dialog--tile" role="dialog" aria-modal="true" aria-labelledby="buy-dialog-title">
        <p className="dialog__lead">
          <PlayerToken color={player.color} className="turn__dot" />
          <span>{asks}</span>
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

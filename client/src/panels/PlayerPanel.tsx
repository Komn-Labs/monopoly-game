import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { GameState, Player, PlayerId } from "@game/shared";
import { formatChange, formatMoney } from "../game/format.js";
import { balance, playerBadges } from "./playerSummary.js";

interface PlayerPanelProps {
  view: GameState;
  /** The other players' "Trade" buttons: whether they work now, and what they open. Left out, there are none. */
  trade?: { enabled: boolean; onOpen: (playerId: PlayerId) => void };
  /** Above 0 when the current player pressed something their debt holds back: their money flashes. */
  nudge?: number;
}

/**
 * Everyone in turn order: name, cash and whose turn it is (their properties are
 * in the panel below). Reads the view, so cash moves with each payment. Each
 * other player's card has a Trade button for the player whose turn it is.
 */
export function PlayerPanel({ view, trade, nudge = 0 }: PlayerPanelProps) {
  const currentId = view.players[view.currentPlayerIndex]?.id;
  return (
    <section className="panel" aria-label="Players">
      <ol className="players">
        {view.players.map((player) => (
          <PlayerCard
            key={player.id}
            view={view}
            player={player}
            current={player.id === currentId}
            onTrade={trade && !player.bankrupt && player.id !== currentId ? () => trade.onOpen(player.id) : undefined}
            tradeEnabled={trade?.enabled ?? false}
            nudge={player.id === currentId ? nudge : 0}
          />
        ))}
      </ol>
    </section>
  );
}

interface PlayerCardProps {
  view: GameState;
  player: Player;
  current: boolean;
  /** Opens the trade window with this player; undefined when there is no Trade button on this card. */
  onTrade?: () => void;
  tradeEnabled: boolean;
  nudge: number;
}

function PlayerCard({ view, player, current, onTrade, tradeEnabled, nudge }: PlayerCardProps) {
  const money = balance(view, player);
  const change = useCashChange(money);
  const badges = playerBadges(view, player);
  const classes = ["player", current && "player--current", player.bankrupt && "player--bankrupt"];

  return (
    <li
      className={classes.filter(Boolean).join(" ")}
      style={{ "--player-color": player.color } as CSSProperties}
      aria-current={current ? "step" : undefined}
    >
      <div className="player__head">
        <span className="player__token" aria-hidden />
        <span className="player__name">{player.name}</span>
        {current && <span className="player__turn">{view.status === "finished" ? "Winner" : "Turn"}</span>}
        {/* A new key on each press restarts the flash. */}
        <span
          key={nudge}
          className={`player__cash ${money < 0 ? "player__cash--negative" : ""} ${nudge > 0 ? "player__cash--nudge" : ""}`}
        >
          {change && (
            <span
              key={change.id}
              className={`cash-change ${change.amount > 0 ? "cash-change--up" : "cash-change--down"}`}
              aria-hidden
            >
              {formatChange(change.amount)}
            </span>
          )}
          {formatMoney(money)}
        </span>
      </div>

      {onTrade && (
        <button
          type="button"
          className="player__trade"
          disabled={!tradeEnabled}
          title={tradeEnabled ? `Offer ${player.name} a trade` : "You can offer a trade before you roll or at the end of your turn"}
          aria-label={`Trade with ${player.name}`}
          onClick={onTrade}
        >
          ⇄ Trade
        </button>
      )}

      {badges.length > 0 && (
        <div className="player__badges">
          {badges.map((badge) => (
            <span key={badge} className="badge">
              {badge}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

/** The last change in `cash`, shown briefly as "+$200" or "−$14". */
function useCashChange(cash: number): { amount: number; id: number } | null {
  const previous = useRef(cash);
  const nextId = useRef(0);
  const [change, setChange] = useState<{ amount: number; id: number } | null>(null);
  useEffect(() => {
    const amount = cash - previous.current;
    previous.current = cash;
    if (amount !== 0) setChange({ amount, id: ++nextId.current });
  }, [cash]);
  return change;
}

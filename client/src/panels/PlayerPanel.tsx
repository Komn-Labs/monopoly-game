import { useEffect, useRef, useState, type CSSProperties } from "react";
import { HOTEL, type GameState, type Player } from "@game/shared";
import { formatChange, formatMoney } from "../game/format.js";
import { playerBadges, propertyChips } from "./playerSummary.js";

/** Everyone in turn order: cash, badges and properties. Reads the view, so cash moves with each payment. */
export function PlayerPanel({ view, onTileClick }: { view: GameState; onTileClick?: (tileIndex: number) => void }) {
  const currentId = view.players[view.currentPlayerIndex]?.id;
  return (
    <section className="panel" aria-label="Players">
      <ol className="players">
        {view.players.map((player) => (
          <PlayerCard
            key={player.id}
            player={player}
            view={view}
            current={player.id === currentId}
            onTileClick={onTileClick}
          />
        ))}
      </ol>
    </section>
  );
}

interface PlayerCardProps {
  player: Player;
  view: GameState;
  current: boolean;
  onTileClick?: (tileIndex: number) => void;
}

function PlayerCard({ player, view, current, onTileClick }: PlayerCardProps) {
  const change = useCashChange(player.cash);
  const badges = playerBadges(player);
  const chips = propertyChips(view, player.id);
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
        {current && <span className="player__turn">Turn</span>}
        <span className={`player__cash ${player.cash < 0 ? "player__cash--negative" : ""}`}>
          {change && (
            <span
              key={change.id}
              className={`cash-change ${change.amount > 0 ? "cash-change--up" : "cash-change--down"}`}
              aria-hidden
            >
              {formatChange(change.amount)}
            </span>
          )}
          {formatMoney(player.cash)}
        </span>
      </div>

      {badges.length > 0 && (
        <div className="player__badges">
          {badges.map((badge) => (
            <span key={badge} className="badge">
              {badge}
            </span>
          ))}
        </div>
      )}

      {chips.length > 0 ? (
        <ul className="chips" aria-label={`${player.name}'s properties`}>
          {chips.map((chip) => (
            <li key={chip.tileIndex}>
              <button
                type="button"
                className={`chip ${chip.mortgaged ? "chip--mortgaged" : ""}`}
                style={chip.color ? { borderColor: chip.color, background: `${chip.color}26` } : undefined}
                title={chip.title}
                aria-label={chip.title}
                onClick={() => onTileClick?.(chip.tileIndex)}
              >
                {chip.icon && <span aria-hidden>{chip.icon} </span>}
                {chip.name}
                {chip.buildings > 0 && (
                  <span className="chip__buildings" aria-hidden>
                    {chip.buildings >= HOTEL ? " 🏨" : ` 🏠${chip.buildings}`}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !player.bankrupt && <p className="player__none">No properties yet</p>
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

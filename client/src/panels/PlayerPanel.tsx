import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { GameState, Player, PlayerId } from "@game/shared";
import type { Connections, KickView } from "../game/gamePlaying.js";
import type { Viewer } from "../game/viewer.js";
import { PlayerPortrait, PlayerToken } from "../board/PlayerToken.js";
import { formatChange, formatMoney } from "../game/format.js";
import { useLook } from "../themes/ThemeRoot.js";
import { balance, playerBadges } from "./playerSummary.js";

interface PlayerPanelProps {
  view: GameState;
  /** The other players' "Trade" buttons: whether they work now, and what they open. Left out, there are none. */
  trade?: { enabled: boolean; onOpen: (playerId: PlayerId) => void };
  /** Above 0 when the current player pressed something their debt holds back: their money flashes. */
  nudge?: number;
  /** Online: lost connections and the turn clock. */
  connections?: Connections;
  /** The player this screen plays (null: every player, on one screen). */
  me?: Viewer;
}

/**
 * Everyone in turn order: name, cash and whose turn it is (their properties are
 * in the panel below). Reads the view, so cash moves with each payment. Each
 * other player's card has a Trade button for the player whose turn it is.
 */
export function PlayerPanel({ view, trade, nudge = 0, connections, me = null }: PlayerPanelProps) {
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
            connection={!player.bankrupt && connections ? connectionOf(connections, player.id, me) : null}
            kick={!player.bankrupt && connections?.kick?.playerId === player.id ? connections.kick : null}
            isMe={me === player.id}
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
  connection: ConnectionLost | null;
  /** The open vote to kick this player, if there is one. */
  kick: KickView | null;
  /** This card is the player this screen plays. */
  isMe: boolean;
}

/** A player whose connection is lost: when the server removes them (if it is their turn), and the extra minute. */
interface ConnectionLost {
  /** `Date.now()` time of the removal; null while it isn't their turn (nothing happens until it is). */
  removeAt: number | null;
  /** Give them the extra minute: only for the other players, while it is offered. */
  extend?: () => void;
}

function connectionOf(connections: Connections, playerId: PlayerId, me: Viewer): ConnectionLost | null {
  if (!connections.away.includes(playerId)) return null;
  const { clock } = connections;
  const timed = clock?.playerId === playerId && clock.reason === "disconnected" ? clock : null;
  return {
    removeAt: timed?.removeAt ?? null,
    extend: timed?.canExtend && me !== playerId ? connections.extend : undefined,
  };
}

function PlayerCard({ view, player, current, onTrade, tradeEnabled, nudge, connection, kick, isMe }: PlayerCardProps) {
  const look = useLook();
  const money = balance(view, player);
  const change = useCashChange(money);
  const badges = playerBadges(view, player);
  const classes = ["player", current && "player--current", player.bankrupt && "player--bankrupt", connection && "player--away"];

  return (
    <li
      className={classes.filter(Boolean).join(" ")}
      style={{ "--player-color": player.color } as CSSProperties}
      aria-current={current ? "step" : undefined}
    >
      <div className="player__head">
        {look ? <PlayerPortrait look={look} color={player.color} /> : <PlayerToken color={player.color} className="player__token" up={current} />}
        <span className="player__who">
          <span className="player__name" title={player.name}>
            {player.name}
          </span>
          {isMe && <span className="player__you">{look ? "(You)" : "you"}</span>}
          {connection && <ConnectionIcon name={player.name} />}
        </span>
        {current && <span className="player__turn">{view.status === "finished" ? "Winner" : look && isMe ? "Your turn" : "Turn"}</span>}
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

      {connection && (
        <div className="player__away">
          {connection.removeAt !== null ? <Countdown until={connection.removeAt} /> : <span>Connection lost</span>}
          {connection.extend && (
            <button type="button" className="player__extend" onClick={connection.extend}>
              +1 minute
            </button>
          )}
        </div>
      )}

      {kick && (
        <div className="player__kick">
          <span>
            {isMe ? "The others can vote to kick you: play to stop it" : "Hasn't played for a while"} · {kick.votes} of {kick.needed} agree
          </span>
          {kick.canVote && (
            <button type="button" className="player__extend" onClick={kick.vote} aria-label={`Kick ${player.name}`}>
              Kick
            </button>
          )}
          {kick.voted && <span className="player__voted">You voted</span>}
        </div>
      )}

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

/** A wifi symbol with a line through it: the player's connection is lost (as the server sees it). */
function ConnectionIcon({ name }: { name: string }) {
  const label = `${name} has lost the connection`;
  return (
    <span className="player__connection" role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="19" r="1.5" fill="currentColor" />
        <path d="M3 3l18 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Seconds left before the server removes the player, counting down. */
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <span className="player__countdown" role="timer" aria-live="off">
      Removed in {seconds} s unless back
    </span>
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

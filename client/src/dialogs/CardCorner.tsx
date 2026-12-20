import type { ReactNode } from "react";
import type { Player } from "@game/shared";
import { PlayerPortrait } from "../board/PlayerToken.js";
import type { Look } from "../themes/look.js";

/** At the top left of a card in a theme with pictures: a player's portrait and name (its owner, or who bids the most), or a few words. `doing` says what they do, where they don't own it. */
export function CardPlayer({ look, player, doing, children }: { look: Look; player?: Player | null; doing?: string; children?: ReactNode }) {
  return (
    <p className={`card-player ${player ? "" : "card-player--nobody"}`}>
      {player && <PlayerPortrait look={look} color={player.color} />}
      <span className="card-player__name">{player ? (doing ? `${player.name} ${doing}` : player.name) : children}</span>
    </p>
  );
}

/** At the top right: closes the card. `focus`: it has the keyboard when the card opens. */
export function CardClose({ onClose, focus = true }: { onClose: () => void; focus?: boolean }) {
  return (
    <button type="button" className="card-close" aria-label="Close" title="Close" autoFocus={focus} onClick={onClose}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}

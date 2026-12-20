import type { ReactNode } from "react";
import { BOARD, type GameState, type Player } from "@game/shared";
import type { Effect, TileEffect } from "../game/effects.js";
import { setKey } from "../game/fullSets.js";
import type { VanState } from "../game/policeVan.js";
import type { Travel } from "../game/trip.js";
import { useLook } from "../themes/ThemeRoot.js";
import { Pieces } from "./Pieces.js";
import { Tile } from "./Tile.js";

interface BoardProps {
  players: Player[];
  /** Whose turn it is: that player's piece is highlighted. */
  currentPlayerId?: string;
  /** Who owns each tile (a band in the owner's colour), its houses or hotel, and mortgages (greyed out). */
  properties?: GameState["properties"];
  /** Makes tiles clickable (and focusable), e.g. to show their details. */
  onTileClick?: (tileIndex: number) => void;
  /** The police van on its way to or from the Go to Jail tile, if it is out. */
  van?: VanState | null;
  /** A piece with legs on its way to its tile. */
  travel?: Travel | null;
  /** Colour sets just completed ("orange:p2"): their tiles shine once. */
  newSets?: Set<string>;
  /** What just happened on the tiles (bought, built, …). */
  effects?: Effect[];
  /** Content for the middle of the board (dice, log, actions…). */
  children?: ReactNode;
}

export function Board({ players, currentPlayerId, properties, onTileClick, van, travel, newSets, effects = [], children }: BoardProps) {
  // A theme with figures draws them over the board (Pieces) instead of on the tiles.
  const look = useLook();
  const carried = van?.carrying ? players.find((p) => p.id === van.carrying) : undefined;
  return (
    <div className="board">
      {BOARD.map((tile) => {
        const property = properties?.[tile.index];
        const ownerId = property?.owner;
        // The latest effect on this tile, if any.
        const effect = effects.filter((e): e is Effect & TileEffect => e.kind === "tile" && e.tileIndex === tile.index).pop();
        return (
          <Tile
            key={tile.index}
            tile={tile}
            // A player in the van rides in it, not on the tile.
            players={players.filter((p) => !p.bankrupt && p.position === tile.index && p.id !== carried?.id)}
            showTokens={!look}
            currentPlayerId={currentPlayerId}
            owner={ownerId ? players.find((p) => p.id === ownerId) : undefined}
            property={property}
            effect={effect}
            onClick={onTileClick}
            van={van?.position === tile.index ? { heading: van.heading, carrying: carried } : undefined}
            newSet={tile.type === "property" && !!ownerId && !!newSets?.has(setKey(tile.group, ownerId))}
          />
        );
      })}
      {look && <Pieces players={players.filter((p) => !p.bankrupt && p.id !== carried?.id)} currentPlayerId={currentPlayerId} travel={travel} />}
      <div className="board__center" style={look ? { backgroundImage: `url("${look.centre}")` } : undefined}>
        {children}
      </div>
    </div>
  );
}

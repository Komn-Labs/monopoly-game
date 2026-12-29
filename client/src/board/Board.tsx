import type { ReactNode } from "react";
import { BOARD, type GameState, type Player, type ThemeWords } from "@game/shared";
import type { Effect, TileEffect } from "../game/effects.js";
import { setKey } from "../game/fullSets.js";
import type { VanOut } from "../game/policeVan.js";
import type { Travel } from "./travel.js";
import { useLook } from "../themes/ThemeRoot.js";
import { Jailer } from "./Jailer.js";
import { Pieces } from "./Pieces.js";
import { Tile } from "./Tile.js";

interface BoardProps {
  /** What the game's theme calls the tiles: `wordsOf(game)`. */
  words: ThemeWords;
  players: Player[];
  /** Whose turn it is: that player's piece is highlighted. */
  currentPlayerId?: string;
  /** Who owns each tile (a band in the owner's colour), its houses or hotel, and mortgages (greyed out). */
  properties?: GameState["properties"];
  /** Makes tiles clickable (and focusable), e.g. to show their details. */
  onTileClick?: (tileIndex: number) => void;
  /** The police van on its way to or from the Go to Jail tile, if it is out; the look says who is drawn: the van or the jailer. */
  van?: VanOut | null;
  /** A piece with legs on its way to its tile. */
  travel?: Travel | null;
  /** Colour sets just completed ("orange:p2"): their tiles shine once. */
  newSets?: Set<string>;
  /** What just happened on the tiles (bought, built, …). */
  effects?: Effect[];
  /** Content for the middle of the board (dice, log, actions…). */
  children?: ReactNode;
}

export function Board({ words, players, currentPlayerId, properties, onTileClick, van, travel, newSets, effects = [], children }: BoardProps) {
  // The figures stand over the board (Pieces), not on the tiles.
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
            words={words}
            // A player in the van rides in it, not on the tile.
            players={players.filter((p) => !p.bankrupt && p.position === tile.index && p.id !== carried?.id)}
            owner={ownerId ? players.find((p) => p.id === ownerId) : undefined}
            property={property}
            effect={effect}
            onClick={onTileClick}
            van={look.fetches.who === "van" && van?.position === tile.index ? { picture: van.picture, carrying: carried } : undefined}
            newSet={tile.type === "property" && !!ownerId && !!newSets?.has(setKey(tile.group, ownerId))}
          />
        );
      })}
      <Pieces players={players.filter((p) => !p.bankrupt && p.id !== carried?.id)} currentPlayerId={currentPlayerId} travel={travel} vanAt={van?.position ?? null} />
      {van && look.fetches.who === "jailer" && <Jailer van={van} prisoner={carried} />}
      <div className="board__center" style={{ backgroundImage: `url("${look.centre}")` }}>
        {children}
      </div>
    </div>
  );
}

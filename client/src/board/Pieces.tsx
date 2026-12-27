import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Player } from "@game/shared";
import type { Travel } from "./travel.js";
import { Walker } from "../dog/Walker.js";
import { usePicturesHere } from "../loading/heldPictures.js";
import { useSheetsHere } from "../loading/sheets.js";
import { motionPictures } from "../themes/look.js";
import { useLook } from "../themes/ThemeRoot.js";
import { FourWayWalker } from "../fourWays/FourWayWalker.js";
import { pieceName, tokenNameFor, type TokenName } from "./PlayerToken.js";
import { BARS_AREA, grown, placePieces, type Piece } from "./standing.js";

/** A piece that hasn't reached a new tile for this long has stopped (a step takes 160 ms: STEP_MS in usePlayback.ts). */
const STOPPED_MS = 250;

const share = (value: number) => `${value.toFixed(3)}%`;

/**
 * The players' figures, standing over the tiles.
 * One layer over the whole board, so a piece glides from tile to tile and may
 * stand taller than its tile.
 */
export function Pieces({ players, currentPlayerId, travel, vanAt = null }: { players: Player[]; currentPlayerId?: string; travel?: Travel | null; vanAt?: number | null }) {
  // Where the police van drives, the pieces stand aside (standing.ts).
  const pieces = placePieces(players, currentPlayerId, vanAt);
  return (
    <div className="pieces">
      {pieces.map((piece) => (
        <PieceOnBoard key={piece.player.id} piece={piece} travel={travel?.playerId === piece.player.id ? travel : null} />
      ))}
      {pieces.some((piece) => piece.inCell) && (
        <span
          className="pieces__bars"
          aria-hidden
          style={{ left: share(BARS_AREA.left), top: share(BARS_AREA.top), width: share(BARS_AREA.width), height: share(BARS_AREA.height) }}
        />
      )}
    </div>
  );
}

/**
 * One piece, drawn the way its theme says. One with legs glides as its still figure until
 * its sheets are here (loading/sheets.ts), and gets its legs between two trips, not on one.
 */
function PieceOnBoard({ piece, travel }: { piece: Piece; travel: Travel | null }) {
  const look = useLook();
  const here = useSheetsHere();
  const token = tokenNameFor(piece.player.color);
  const motions = look.motions(token);
  const ready = motions !== undefined && here(motionPictures(motions));
  const [walks, setWalks] = useState(ready);
  if (ready && !walks && !travel) setWalks(true);
  if (walks && motions?.kind === "sideways") {
    return <Walker piece={piece} name={pieceName(token)} sheet={motions.sheet} travel={travel?.kind === "sideways" ? travel : null} />;
  }
  if (walks && motions?.kind === "fourWays") {
    return <FourWayWalker piece={piece} name={pieceName(token)} motions={motions} travel={travel?.kind === "fourWays" ? travel : null} />;
  }
  // As big as it will be with its legs.
  const still = motions?.kind === "fourWays" ? { ...piece, ...grown(piece, motions.scale) } : piece;
  return <Figure piece={still} token={token} strip={look.figure(token)} coin={look.coin(token).whole} />;
}

/** A player's figure by itself, on its first frame. Their coin until its picture is here. */
export function StillFigure({ color, className }: { color: string; className: string }) {
  const look = useLook();
  const token = tokenNameFor(color);
  const strip = look.figure(token);
  const here = usePicturesHere(strip);
  return (
    <span
      className={here ? `piece__frames ${className}` : `piece__coin coin ${className}`}
      style={{ "--strip": `url("${strip}")`, "--coin": `url("${look.coin(token).whole}")` } as CSSProperties}
      aria-hidden
    />
  );
}

/** A player's figure big beside their name, in the middle of the board: it plays its strip once as it appears. */
export const TurnFigure = ({ color }: { color: string }) => <StillFigure color={color} className="turn__figure" />;

/**
 * One piece: its strip of frames, and the shadows that stand it on the board.
 * The strip plays while the piece moves. Once it has stopped, the round it is
 * in plays to its end, so the piece always comes to rest on the first frame.
 * Without its picture (a phone with no internet) its coin stands there instead.
 */
function Figure({ piece, token, strip, coin }: { piece: Piece; token: TokenName; strip: string; coin: string }) {
  const here = usePicturesHere(strip);
  const { player, current, facesLeft, left, top, width, z } = piece;
  const [moving, setMoving] = useState(false);
  const lastTile = useRef(player.position);
  const movedAt = useRef(0);

  useEffect(() => {
    if (lastTile.current === player.position) return;
    lastTile.current = player.position;
    movedAt.current = performance.now();
    setMoving(true);
  }, [player.position]);

  const classes = ["piece", current && "piece--current", facesLeft && "piece--left", moving && "piece--moving"].filter(Boolean).join(" ");
  return (
    <span
      className={classes}
      style={
        { left: share(left), top: share(top), width: share(width), zIndex: z, "--strip": `url("${strip}")`, "--coin": `url("${coin}")`, "--player-color": player.color } as CSSProperties
      }
    >
      <span className="piece__ground" aria-hidden />
      {here && <span className="piece__frames piece__cast" aria-hidden />}
      <span className="piece__body">
        <span
          className={here ? "piece__frames piece__figure" : "piece__coin coin"}
          role="img"
          aria-label={`${player.name}, ${pieceName(token)}`}
          onAnimationIteration={() => {
            if (performance.now() - movedAt.current > STOPPED_MS) setMoving(false);
          }}
        />
      </span>
    </span>
  );
}

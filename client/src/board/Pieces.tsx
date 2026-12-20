import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Player } from "@game/shared";
import type { Travel } from "../game/trip.js";
import { useLook } from "../themes/ThemeRoot.js";
import { MOTIONS, nextIdle, type IdleMotion } from "./motions.js";
import { tokenNameFor, type TokenName } from "./PlayerToken.js";
import { BARS_AREA, placePieces, type Piece } from "./standing.js";

/** A piece that hasn't reached a new tile for this long has stopped (a step takes 160 ms: STEP_MS in usePlayback.ts). */
const STOPPED_MS = 250;

const share = (value: number) => `${value.toFixed(3)}%`;

/**
 * The players' figures, standing over the tiles (a theme that has figures).
 * One layer over the whole board, so a piece glides from tile to tile and may
 * stand taller than its tile.
 */
export function Pieces({ players, currentPlayerId, travel }: { players: Player[]; currentPlayerId?: string; travel?: Travel | null }) {
  const look = useLook();
  if (!look) return null;
  const pieces = placePieces(players, currentPlayerId);
  return (
    <div className="pieces">
      {pieces.map((piece) => {
        const token = tokenNameFor(piece.player.color);
        const motions = look.motions(token);
        if (motions) {
          const going = travel?.playerId === piece.player.id ? travel : null;
          return <Walker key={piece.player.id} piece={piece} token={token} sheet={motions} travel={going} />;
        }
        return <Figure key={piece.player.id} piece={piece} token={token} strip={look.figure(token)} />;
      })}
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

/** A player's figure big beside their name, in the middle of the board: it plays its strip once as it appears. Null in General. */
export function TurnFigure({ color }: { color: string }) {
  const look = useLook();
  if (!look) return null;
  return <span className="piece__frames turn__figure" style={{ "--strip": `url("${look.figure(tokenNameFor(color))}")` } as CSSProperties} aria-hidden />;
}

/**
 * One piece: its strip of frames, and the shadows that stand it on the board.
 * The strip plays while the piece moves. Once it has stopped, the round it is
 * in plays to its end, so the piece always comes to rest on the first frame.
 */
function Figure({ piece, token, strip }: { piece: Piece; token: TokenName; strip: string }) {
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
        { left: share(left), top: share(top), width: share(width), zIndex: z, "--strip": `url("${strip}")`, "--player-color": player.color } as CSSProperties
      }
    >
      <span className="piece__ground" aria-hidden />
      <span className="piece__frames piece__cast" aria-hidden />
      <span className="piece__body">
        <span
          className="piece__frames piece__figure"
          role="img"
          aria-label={`${player.name}, the ${token}`}
          onAnimationIteration={() => {
            if (performance.now() - movedAt.current > STOPPED_MS) setMoving(false);
          }}
        />
      </span>
    </span>
  );
}

/**
 * A piece with legs (motions.ts). It sits; on its way it stands up, then walks
 * or runs, looking where it goes (`travel`); once there it sits down. While it
 * sits it scratches, tilts its head or yawns now and then.
 */
function Walker({ piece, token, sheet, travel }: { piece: Piece; token: TokenName; sheet: string; travel: Travel | null }) {
  const { player, current, left, top, width, z } = piece;
  // Sitting down is played only after a trip; at the start and after an idle motion it already sits.
  const [arriving, setArriving] = useState(false);
  const [idle, setIdle] = useState<IdleMotion | null>(null);
  const lastIdle = useRef<IdleMotion | null>(null);
  const travelling = travel !== null;
  if (travelling && !arriving) setArriving(true);
  if (travelling && idle) setIdle(null);

  useEffect(() => {
    if (travelling || idle || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { motion, waitMs } = nextIdle(lastIdle.current);
    const timer = setTimeout(() => {
      lastIdle.current = motion;
      setArriving(false);
      setIdle(motion);
    }, waitMs);
    return () => clearTimeout(timer);
  }, [travelling, idle]);

  const motion = travel?.motion ?? idle ?? "sit";
  const { row, frames, frameMs } = MOTIONS[motion];
  const facesLeft = travel?.heading === "left" || (travel?.heading !== "right" && piece.facesLeft);
  const classes = ["piece", "piece--walker", current && "piece--current", facesLeft && "piece--left", travel && "piece--travelling"].filter(Boolean).join(" ");
  const strip = `piece__frames piece__motion ${travel || idle || arriving ? `piece__motion--${motion}` : ""}`;
  return (
    <span
      className={classes}
      style={
        {
          left: share(left),
          top: share(top),
          width: share(width),
          zIndex: z,
          "--strip": `url("${sheet}")`,
          "--row": row,
          "--frames": frames,
          "--frame-time": `${frameMs}ms`,
          "--step-time": `${travel?.stepMs ?? 0}ms`,
          "--player-color": player.color,
        } as CSSProperties
      }
    >
      <span className="piece__ground" aria-hidden />
      {/* A new element for each motion, so it starts on its first frame. */}
      <span key={`cast ${motion}`} className={`${strip} piece__cast`} aria-hidden />
      <span className="piece__body">
        <span key={motion} className={`${strip} piece__figure`} role="img" aria-label={`${player.name}, the ${token}`} onAnimationEnd={() => setIdle(null)} />
      </span>
    </span>
  );
}

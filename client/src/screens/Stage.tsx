/**
 * Who is in the room: each player's piece as a big figure on its stand, and an
 * empty stand for every open seat.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PlayerId, Room } from "@game/shared";
import { tokenNameFor, type TokenName } from "../board/PlayerToken.js";
import { OPEN_SEAT, playerPicture, preloadPlayerPictures } from "./lobbyArt.js";

/**
 * A piece's figure. On a slow connection the picture arrives late: until it
 * does, a soft stand-in with a spinner holds its place (the browser's own
 * "alt" text would show instead), and the figure drops in once it is here.
 */
function Figure({ piece }: { piece: TokenName }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  const img = useRef<HTMLImageElement>(null);
  // A picture the browser already has is done before React listens for it.
  useLayoutEffect(() => {
    if (img.current?.complete && img.current.naturalWidth > 0) setState("loaded");
  }, []);
  return (
    <span className={`stage__pic stage__pic--${state}`}>
      <img
        ref={img}
        className="stage__figure"
        src={playerPicture(piece)}
        alt={`The ${piece}`}
        width={640}
        height={640}
        onLoad={() => setState("loaded")}
        onError={() => setState("failed")}
      />
      {state !== "loaded" && (
        <span className="stage__loading" role={state === "loading" ? "status" : undefined} aria-label={state === "loading" ? `Loading the ${piece}` : undefined}>
          {state === "loading" ? <span className="stage__spinner" aria-hidden /> : <span className="stage__failed">Picture not available</span>}
        </span>
      )}
    </span>
  );
}

export function Stage({ room, me }: { room: Room; me: PlayerId | null }) {
  const open = Math.max(0, room.maxPlayers - room.seats.length);
  // Fetch every piece's picture once the room is open, so choosing one is instant.
  useEffect(preloadPlayerPictures, []);
  return (
    <section className="stage" aria-label="Players">
      <div className="stage__street" aria-hidden />
      <div className="stage__floor" aria-hidden />
      <ol className="stage__seats" data-seats={room.seats.length + open}>
        {room.seats.map((seat) => {
          const piece = tokenNameFor(seat.color);
          const away = room.away.includes(seat.id);
          const notes = [seat.id === me && "you", seat.id === room.hostId && "host", away && "connection lost"].filter(Boolean);
          return (
            <li key={seat.id} className={away ? "stage__seat stage__seat--away" : "stage__seat"}>
              {/* A new key when the piece changes, so the new figure drops in. */}
              <Figure key={piece} piece={piece} />
              <span className="stage__name" title={seat.name}>{seat.name}</span>
              <span className="stage__note">{notes.join(", ")}</span>
            </li>
          );
        })}
        {Array.from({ length: open }, (_, i) => (
          <li key={`open-${i}`} className="stage__seat">
            <img src={OPEN_SEAT} alt="" width={640} height={640} />
            <span className="stage__name">Open seat</span>
            <span className="stage__note">waiting for a player</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

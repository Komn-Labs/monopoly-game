/**
 * Who is in the room: each player's piece as a big figure on its stand, and an
 * empty stand for every open seat.
 */
import type { PlayerId, Room } from "@game/shared";
import { tokenNameFor } from "../board/PlayerToken.js";
import { OPEN_SEAT, playerPicture } from "./lobbyArt.js";

export function Stage({ room, me }: { room: Room; me: PlayerId | null }) {
  const open = Math.max(0, room.maxPlayers - room.seats.length);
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
              <img key={piece} className="stage__figure" src={playerPicture(piece)} alt={`The ${piece}`} width={640} height={640} />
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

/**
 * Who is in the room (11.10): each player's piece on a stand in its colour, under
 * the board the game will be played on, with their name and what they are (you,
 * the host, joined, connection lost). Each open seat is a gold ring with Invite.
 */
import { useEffect, type CSSProperties } from "react";
import { PLAYER_COLORS, type PlayerId, type Room } from "@game/shared";
import { BotMark } from "../game/BotMark.js";
import { tokenNameFor } from "../board/PlayerToken.js";
import { motionPictures, type Look } from "../themes/look.js";
import { InviteLink } from "./InviteLink.js";
import { preload, standPicture } from "./lobbyArt.js";
import { RoomIcon } from "./RoomIcons.js";
import { StageFigure } from "./StageFigure.js";

/** What a seat says under the name, and its icon. */
export function seatNote(room: Room, id: PlayerId, me: PlayerId | null): { text: string; icon: "crown" | "joined" | "away" } {
  if (room.seats.find((seat) => seat.id === id)?.bot) return { text: "Computer player", icon: "joined" };
  const away = room.away.includes(id);
  const host = id === room.hostId;
  const parts = [id === me && "You", host && "Host", away && (host || id === me ? "connection lost" : "Connection lost")].filter((part): part is string => typeof part === "string");
  return { text: parts.join(" · ") || "Joined", icon: away ? "away" : host ? "crown" : "joined" };
}

/**
 * `onAddBot` and `onRemoveBot`: only the host has them, and only before the
 * start: an open seat then offers "Add bot", and a bot's seat a way to remove it.
 */
export function Stage({
  room,
  me,
  look,
  onAddBot,
  onRemoveBot,
}: {
  room: Room;
  me: PlayerId | null;
  look: Look;
  onAddBot?: () => void;
  onRemoveBot?: (seatId: PlayerId) => void;
}) {
  const open = Math.max(0, room.maxPlayers - room.seats.length);
  // Fetch every piece's pictures once the room is open, so picking one is instant.
  useEffect(() => {
    const pieces = PLAYER_COLORS.map((color) => tokenNameFor(color.value));
    preload(
      pieces.flatMap((piece) => {
        const motions = look.motions(piece);
        return [standPicture(piece), ...(motions ? motionPictures(motions) : [look.figure(piece)])];
      }),
    );
  }, [look]);
  return (
    <section className="stage" aria-label="Players">
      <ol className="stage__seats" data-seats={room.seats.length + open}>
        {room.seats.map((seat) => {
          const piece = tokenNameFor(seat.color);
          const note = seatNote(room, seat.id, me);
          const classes = ["stage__seat", seat.id === me && "stage__seat--me", room.away.includes(seat.id) && "stage__seat--away"];
          return (
            <li key={seat.id} className={classes.filter(Boolean).join(" ")} style={{ "--seat-color": seat.color } as CSSProperties}>
              {/* A new key when the piece changes, so the new one drops in and does something at once. */}
              <StageFigure key={piece} piece={piece} look={look} />
              <span className="stage__name" title={seat.name}>
                {seat.bot && <BotMark />}
                {seat.name}
              </span>
              <span className={`stage__note stage__note--${note.icon}`}>
                <RoomIcon name={note.icon} />
                {note.text}
              </span>
              {seat.bot && onRemoveBot && (
                <button type="button" className="stage__remove" aria-label={`Remove ${seat.name}`} title={`Remove ${seat.name}`} onClick={() => onRemoveBot(seat.id)}>
                  ✕ Remove
                </button>
              )}
            </li>
          );
        })}
        {Array.from({ length: open }, (_, i) => (
          <li key={`open-${i}`} className="stage__seat stage__seat--open">
            <span className="stage__ring" aria-hidden>
              <span className="stage__waiting" />
            </span>
            <span className="stage__name">Open seat</span>
            <InviteLink code={room.code} label="Invite" className="invite--seat" />
            {onAddBot && (
              <button type="button" className="stage__add-bot" onClick={onAddBot}>
                <BotMark /> Add bot
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

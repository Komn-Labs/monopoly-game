/**
 * Which country a player is in, for the admin page (docs/ADMIN.md, section 5).
 * Cloudflare tells it with every connection (worker.ts). It is kept in memory
 * only, until the room closes, and is in no message to a player.
 */
import type { PlayerId } from "@game/shared";

export const UNKNOWN_COUNTRY = "??";

/** Two letters, as Cloudflare says them (`LK`), or `??`: it writes `XX` when it doesn't know, and `T1` for Tor. */
export const countryOf = (given: string | null | undefined): string => (given && /^[A-Z]{2}$/.test(given) && given !== "XX" ? given : UNKNOWN_COUNTRY);

/** Where the player of each seat last connected from; kept while they are away. After a restart nobody's is known until they are back. */
export class Countries {
  private readonly rooms = new Map<string, Map<PlayerId, string>>();

  sat(code: string, id: PlayerId, country: string): void {
    const seats = this.rooms.get(code) ?? new Map<PlayerId, string>();
    this.rooms.set(code, seats.set(id, country));
  }

  of(code: string, id: PlayerId): string {
    return this.rooms.get(code)?.get(id) ?? UNKNOWN_COUNTRY;
  }

  /** The seat is gone. */
  left(code: string, id: PlayerId): void {
    this.rooms.get(code)?.delete(id);
  }

  closed(code: string): void {
    this.rooms.delete(code);
  }
}

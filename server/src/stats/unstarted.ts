/** Why rooms close without a game, for the admin page: who came and went while each waited. In memory only: after a restart it isn't known. */
import type { PlayerId } from "@game/shared";

/** Only the player who opened it was ever there; they left while others stayed; or the others left first. */
export type WhyUnstarted = "nobody-came" | "host-left" | "everyone-left" | "unknown";

export class WaitingRooms {
  private readonly rooms = new Map<string, { opener: PlayerId; others: boolean; hostLeft: boolean } | null>();

  opened(code: string, opener: PlayerId): void {
    this.rooms.set(code, { opener, others: false, hostLeft: false });
  }

  /** Open again after a restart. */
  reopened(code: string): void {
    this.rooms.set(code, null);
  }

  joined(code: string, id: PlayerId): void {
    const room = this.rooms.get(code);
    if (room && id !== room.opener) room.others = true;
  }

  /** Someone gave up their seat, and others are still in the room. */
  left(code: string, id: PlayerId): void {
    const room = this.rooms.get(code);
    if (room && id === room.opener) room.hostLeft = true;
  }

  started(code: string): void {
    this.rooms.delete(code);
  }

  /** The room is gone; null: its game had begun. */
  closed(code: string): WhyUnstarted | null {
    const room = this.rooms.get(code);
    if (room === undefined) return null;
    this.rooms.delete(code);
    if (room === null) return "unknown";
    return !room.others ? "nobody-came" : room.hostLeft ? "host-left" : "everyone-left";
  }
}

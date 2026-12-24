/**
 * Who is in each room's live chat (SPEC.md Part 2, C3). The voices go from
 * browser to browser, never through the server: it only says who is in the
 * call and passes on what two browsers need to find each other (`checkSignal`).
 * Nothing is saved: after a restart the browsers join again.
 */
import type { CallCandidate, CallMember, CallSignal, PlayerId } from "@game/shared";

export class Calls {
  /** By room code, in the order they joined. */
  private readonly rooms = new Map<string, CallMember[]>();
  private lastSession = 0;

  members(code: string): CallMember[] {
    return this.rooms.get(code) ?? [];
  }

  /** Joins, or joins again: with a new session, so the others start a new connection to this browser. */
  join(code: string, id: PlayerId, name: string, muted: boolean): number {
    const session = ++this.lastSession;
    this.rooms.set(code, [...this.members(code).filter((member) => member.id !== id), { id, name, session, muted }]);
    return session;
  }

  /** Whether they were in the call. */
  leave(code: string, id: PlayerId): boolean {
    const before = this.members(code);
    const after = before.filter((member) => member.id !== id);
    if (after.length === 0) this.rooms.delete(code);
    else this.rooms.set(code, after);
    return after.length < before.length;
  }

  /** Whether that changed anything. */
  mute(code: string, id: PlayerId, muted: boolean): boolean {
    const member = this.members(code).find((one) => one.id === id);
    if (!member || member.muted === muted) return false;
    this.rooms.set(code, this.members(code).map((one) => (one === member ? { ...one, muted } : one)));
    return true;
  }

  close(code: string): void {
    this.rooms.delete(code);
  }
}

const MAX_SDP = 15_000;
const MAX_CANDIDATES = 30;
const MAX_CANDIDATE = 500;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function candidateOf(value: unknown): CallCandidate | null {
  if (!isRecord(value)) return null;
  const { candidate, sdpMid, sdpMLineIndex } = value;
  if (typeof candidate !== "string" || candidate.length > MAX_CANDIDATE) return null;
  if (sdpMid !== null && (typeof sdpMid !== "string" || sdpMid.length > 100)) return null;
  if (sdpMLineIndex !== null && !(Number.isInteger(sdpMLineIndex) && (sdpMLineIndex as number) >= 0 && (sdpMLineIndex as number) < 100)) return null;
  return { candidate, sdpMid, sdpMLineIndex: sdpMLineIndex as number | null };
}

/** The signal with only the fields it should have, or null if it isn't one. What the texts say is for the browsers. */
export function checkSignal(value: unknown): CallSignal | null {
  if (!isRecord(value)) return null;
  const { description, candidates } = value;
  if (isRecord(description)) {
    const { type, sdp } = description;
    if ((type !== "offer" && type !== "answer") || typeof sdp !== "string" || sdp.length > MAX_SDP) return null;
    return { description: { type, sdp } };
  }
  if (!Array.isArray(candidates) || candidates.length === 0 || candidates.length > MAX_CANDIDATES) return null;
  const checked = candidates.map(candidateOf);
  return checked.every((one) => one !== null) ? { candidates: checked } : null;
}

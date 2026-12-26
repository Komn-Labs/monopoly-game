/**
 * Proof that a game's moves and a seat's token came from this server, kept
 * with a secret key the server holds across restarts (`MOVE_KEY`).
 *
 * After a restart the server has forgotten its rooms and the browsers open
 * them again from their own copies (ROADMAP 6.5). It can't tell by the
 * moves alone that they are the game's (it has forgotten its random values), so without proof a
 * browser could send made-up moves, or claim another player's seat. With the
 * key, every move and every game start carries a signature, and a seat's
 * token is derived from the key: a copy is accepted only if the server could
 * have made it. A browser can still hold back the end of its copy (another's
 * longer copy then wins), but can't invent, change or splice moves.
 *
 * With no key nothing is signed and copies are trusted as they are. That is only
 * for development: `signerFor` refuses it to a server that is live.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { DEV_VERSION, type GameStart, type Move, type PlayerId } from "@game/shared";

const SHORTEST_KEY = 16;

/**
 * Why a server of this game version must not run with this key, or null. Only
 * the source run by `npm run dev` may do without one: anywhere else a browser
 * could bring back a game with made-up moves, or in another player's seat.
 */
export function keyProblem(key: string | undefined, version: string): string | null {
  if (!key) return version === DEV_VERSION ? null : "MOVE_KEY is not set";
  return key.length < SHORTEST_KEY ? `MOVE_KEY must be at least ${SHORTEST_KEY} characters` : null;
}

/** What signs this server's moves; undefined in development without a key. Throws if it may not run with this key. */
export function signerFor(key: string | undefined, version: string): Signer | undefined {
  const problem = keyProblem(key, version);
  if (problem) throw new Error(problem);
  return key ? new Signer(key) : undefined;
}

/** JSON with object keys in a fixed order, so the same data always signs the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export class Signer {
  private readonly key: Buffer;

  constructor(key: string | Buffer) {
    this.key = Buffer.from(key);
  }

  private mac(kind: string, ...parts: unknown[]): string {
    return createHmac("sha256", this.key).update(`${kind}\n${parts.map(canonicalJson).join("\n")}`).digest("base64url");
  }

  /** A signature for a game's start, in the room with this code. */
  signStart(code: string, start: GameStart): string {
    const { sig: _sig, ...plain } = start;
    return this.mac("start", code, plain);
  }

  /** A signature for a move, bound to its room and to the game's seed, so a move can't be put into another game. */
  signMove(code: string, seed: string, move: Move): string {
    const { sig: _sig, ...plain } = move;
    return this.mac("move", code, seed, plain);
  }

  /** A seat's secret token: the same for the same seat, so the server can check it after a restart. */
  tokenFor(code: string, seatId: PlayerId): string {
    return this.mac("token", code, seatId);
  }

  startIsValid(code: string, start: GameStart): boolean {
    return same(start.sig, this.signStart(code, start));
  }

  moveIsValid(code: string, seed: string, move: Move): boolean {
    return same(move.sig, this.signMove(code, seed, move));
  }

  tokenIsValid(code: string, seatId: PlayerId, token: unknown): boolean {
    return same(token, this.tokenFor(code, seatId));
  }
}

/** Equal strings, compared without leaking how much matched. */
function same(given: unknown, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

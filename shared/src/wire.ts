/**
 * How the messages of protocol.ts travel over a plain WebSocket: the text
 * frames, and the few fixed signs around them. Used by the server's hub
 * (`server/src/hub.ts`) and the page's connection (`client/src/connection.ts`).
 *
 * - A message is `[event, args]`; one that wants an answer is
 *   `[event, args, id]`, and its answer is `[id, reply]`.
 * - A voice recording is written as `{"$bin": base64}` and comes out as an
 *   ArrayBuffer, but only in the messages of `CARRY_SOUND`. In any other,
 *   `$bin` is a name like any other to both ends: a player who writes it into a
 *   move must not make a message that the others can't read.
 * - The server says `WELCOME` once the page may send, and `PING` now and then;
 *   the page answers `PONG`. A side that hears nothing for `SILENT_MS` takes
 *   the connection as lost: a phone that leaves its Wi-Fi says no goodbye.
 */

/** The address of the live connection; the page's game version is its `version` parameter. */
export const SOCKET_PATH = "/socket";

export const WELCOME = "welcome";
export const PING = "ping";
export const PONG = "pong";

export const PING_EVERY_MS = 25_000;
/** With no sign of the other side for this long, the connection is lost. */
export const SILENT_MS = PING_EVERY_MS + 20_000;

/** The messages that may hold a recording. */
const CARRY_SOUND: ReadonlySet<string> = new Set(["chat:voice", "chat:message", "chat:history"]);

/** Why the server closed the connection, beyond the standard codes. */
export const CLOSED_OLD_VERSION = 4001;
export const CLOSED_BY_SERVER = 4002;

/** A message, or (`id` only) the answer to one. */
export type Frame = { event: string; args: unknown[]; id?: number } | { answerTo: number; reply: unknown };

export function encodeMessage(event: string, args: readonly unknown[], id?: number): string {
  const message = id === undefined ? [event, args] : [event, args, id];
  return CARRY_SOUND.has(event) ? writeWithSound(message) : JSON.stringify(message);
}

export function encodeAnswer(id: number, reply: unknown): string {
  return JSON.stringify([id, reply]);
}

/** The frame in `text`, or null if it isn't one. Its contents are not checked: whoever reads them must. */
export function decodeFrame(text: string): Frame | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
    if (CARRY_SOUND.has(eventIn(text) ?? "")) value = withSound(value);
  } catch {
    return null; // not JSON, nested too deep, or not base64
  }
  if (!Array.isArray(value)) return null;
  const [first, second, id] = value as unknown[];
  if (typeof first === "number") return { answerTo: first, reply: second };
  if (typeof first !== "string" || !Array.isArray(second)) return null;
  if (id === undefined) return { event: first, args: second };
  return Number.isSafeInteger(id) ? { event: first, args: second, id: id as number } : null;
}

/**
 * The name of the message in `text`, without reading the rest: what may be read,
 * and how much of it, depends on it. Null for an answer, or for text that
 * doesn't begin as `encodeMessage` writes it.
 */
export function eventIn(text: string): string | null {
  return /^\["([a-z]+(?::[a-zA-Z]+)?)",/.exec(text.slice(0, 40))?.[1] ?? null;
}

/** The number the sender wants its answer under, without reading the message; undefined if it wants none. */
export function idIn(text: string): number | undefined {
  const id = Number(/,(\d{1,16})\]$/.exec(text.slice(-20))?.[1] ?? NaN);
  return Number.isSafeInteger(id) ? id : undefined;
}

const BINARY = "$bin";

const bytesOf = (value: unknown): Uint8Array | null => {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return null;
};

function writeWithSound(value: unknown): string {
  // `this[key]` is the value itself: `item` has been through toJSON, which spoils a Node Buffer.
  return JSON.stringify(value, function (this: Record<string, unknown>, key, item: unknown) {
    const bytes = bytesOf(this[key]);
    return bytes ? { [BINARY]: toBase64(bytes) } : item;
  });
}

/** Puts the recordings in place, in the value itself. JSON.parse can do this too, but takes twenty times as long over many small things. */
function withSound(item: unknown): unknown {
  if (typeof item !== "object" || item === null) return item;
  if (Array.isArray(item)) {
    for (let i = 0; i < item.length; i++) item[i] = withSound(item[i]);
    return item;
  }
  const record = item as Record<string, unknown>;
  const keys = Object.keys(record);
  const text = record[BINARY];
  if (keys.length === 1 && typeof text === "string") return fromBase64(text);
  for (const key of keys) {
    const inside = record[key];
    // Only what can hold a recording is written back: "__proto__" may be a name here, and setting it would do more than that.
    if (typeof inside !== "object" || inside === null) continue;
    const read = withSound(inside);
    if (read !== inside) Object.defineProperty(record, key, { value: read, writable: true, enumerable: true, configurable: true });
  }
  return record;
}

// By hand, as shared/ has no browser or Node functions (`btoa`, `Buffer`).
/** Text is put together this many characters at a time: one by one takes many times the memory. */
const PIECE = 8192;
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VALUES = new Map([...DIGITS].map((digit, value) => [digit.charCodeAt(0), value]));

function toBase64(bytes: Uint8Array): string {
  const codes = new Uint8Array(Math.ceil(bytes.length / 3) * 4);
  let at = 0;
  for (let i = 0; i < bytes.length; i += 3) {
    const three = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    for (const shift of [18, 12, 6, 0]) codes[at++] = DIGITS.charCodeAt((three >> shift) & 63);
  }
  const missing = (3 - (bytes.length % 3)) % 3;
  codes.fill("=".charCodeAt(0), codes.length - missing);
  const pieces: string[] = [];
  for (let i = 0; i < codes.length; i += PIECE) pieces.push(String.fromCharCode(...codes.subarray(i, i + PIECE)));
  return pieces.join("");
}

function fromBase64(text: string): ArrayBuffer {
  if (text.length % 4 !== 0) throw new Error("Not base64");
  const digits = text.length - (text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0);
  const bytes = new Uint8Array(Math.floor((digits * 3) / 4));
  let bits = 0;
  let held = 0;
  let at = 0;
  for (let i = 0; i < digits; i++) {
    const value = VALUES.get(text.charCodeAt(i));
    if (value === undefined) throw new Error("Not base64");
    held = ((held << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[at++] = (held >> bits) & 255;
    }
  }
  return bytes.buffer;
}

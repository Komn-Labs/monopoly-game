/**
 * Checking a voice message before the room hears it (SPEC.md Part 2: the
 * server checks the shape and size of what it is sent). The audio is never
 * played or decoded here: it must be binary of a sane size, name a kind of
 * recording browsers make, and begin with that kind's file signature.
 */
import { MAX_VOICE_BYTES, MAX_VOICE_MS, VOICE_MIME_TYPES } from "@game/shared";

export interface CheckedVoice {
  audio: Buffer;
  /** The kind without its codec part, e.g. "audio/webm". */
  mime: string;
  ms: number;
}

/** The first bytes of each kind: WebM (EBML), Ogg, and MP4 (the box type "ftyp" at byte 4). */
const SIGNATURES: Record<string, (bytes: Buffer) => boolean> = {
  "audio/webm": (b) => b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  "audio/ogg": (b) => b.length > 4 && b.toString("latin1", 0, 4) === "OggS",
  "audio/mp4": (b) => b.length > 8 && b.toString("latin1", 4, 8) === "ftyp",
};

/** The audio as a Buffer if it is binary (wire.ts makes it an ArrayBuffer), else null. */
function asBuffer(audio: unknown): Buffer | null {
  if (Buffer.isBuffer(audio)) return audio;
  if (audio instanceof ArrayBuffer) return Buffer.from(audio);
  if (ArrayBuffer.isView(audio)) return Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength);
  return null;
}

/** The voice message if it is acceptable, otherwise why not (a sentence for the sender). */
export function checkVoice(audio: unknown, mime: unknown, ms: unknown): CheckedVoice | string {
  const bytes = asBuffer(audio);
  if (!bytes) return "A voice message must be a recording";
  if (bytes.length === 0) return "The recording is empty";
  if (bytes.length > MAX_VOICE_BYTES) return `A voice message can be at most ${MAX_VOICE_BYTES / 1000} KB`;
  if (typeof mime !== "string") return "A voice message needs its kind of recording";
  const kind = mime.split(";")[0]!.trim().toLowerCase();
  if (!VOICE_MIME_TYPES.includes(kind)) return "That kind of recording isn't supported";
  if (!SIGNATURES[kind]!(bytes)) return "That isn't a recording of the kind it says";
  // A little over the limit is allowed: the recorder takes a moment to stop.
  if (typeof ms !== "number" || !Number.isInteger(ms) || ms < 1 || ms > MAX_VOICE_MS + 1000) {
    return `A voice message can last at most ${MAX_VOICE_MS / 1000} seconds`;
  }
  return { audio: bytes, mime: kind, ms: Math.min(ms, MAX_VOICE_MS) };
}

import { describe, expect, it } from "vitest";
import { MAX_VOICE_BYTES, MAX_VOICE_MS } from "@game/shared";
import { checkVoice } from "./voice.js";

const webm = (length = 100) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(length)]);
const ogg = () => Buffer.concat([Buffer.from("OggS"), Buffer.alloc(50)]);
const mp4 = () => Buffer.concat([Buffer.alloc(4), Buffer.from("ftypisom"), Buffer.alloc(50)]);

describe("checking a voice message", () => {
  it("takes WebM, Ogg and MP4 recordings, with or without a codec, and gives the kind plainly", () => {
    expect(checkVoice(webm(), "audio/webm;codecs=opus", 2000)).toMatchObject({ mime: "audio/webm", ms: 2000 });
    expect(checkVoice(webm(), " Audio/WebM ", 1)).toMatchObject({ mime: "audio/webm" });
    expect(checkVoice(ogg(), "audio/ogg; codecs=opus", 500)).toMatchObject({ mime: "audio/ogg" });
    expect(checkVoice(mp4(), "audio/mp4", 500)).toMatchObject({ mime: "audio/mp4" });
  });

  it("takes the bytes however Socket.IO or a test hands them over", () => {
    const bytes = webm();
    for (const audio of [bytes, new Uint8Array(bytes), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)]) {
      const checked = checkVoice(audio, "audio/webm", 100);
      expect(typeof checked).toBe("object");
      expect(Buffer.compare((checked as { audio: Buffer }).audio, bytes)).toBe(0);
    }
  });

  it.each([
    ["text, not a recording", "hello", "audio/webm", 100],
    ["nothing", undefined, "audio/webm", 100],
    ["an empty recording", Buffer.alloc(0), "audio/webm", 100],
    ["a recording that is too big", webm(MAX_VOICE_BYTES), "audio/webm", 100],
    ["a kind that isn't audio", webm(), "text/html", 100],
    ["a kind that isn't a string", webm(), 5, 100],
    ["a kind that doesn't match the bytes", ogg(), "audio/webm", 100],
    ["bytes with no known start", Buffer.from("just some text, not audio"), "audio/webm", 100],
    ["no length", webm(), "audio/webm", undefined],
    ["a length that isn't a whole number", webm(), "audio/webm", 1.5],
    ["a length of zero", webm(), "audio/webm", 0],
    ["a negative length", webm(), "audio/webm", -5],
    ["a length that isn't a number", webm(), "audio/webm", "100"],
    ["a length far over the limit", webm(), "audio/webm", MAX_VOICE_MS + 5000],
    ["a length of infinity", webm(), "audio/webm", Infinity],
  ])("refuses %s", (_name, audio, mime, ms) => {
    expect(typeof checkVoice(audio, mime, ms)).toBe("string");
  });

  it("allows a second over the limit for the recorder to stop, but counts it as the limit", () => {
    expect(checkVoice(webm(), "audio/webm", MAX_VOICE_MS + 900)).toMatchObject({ ms: MAX_VOICE_MS });
  });
});

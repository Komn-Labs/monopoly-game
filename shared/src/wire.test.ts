import { describe, expect, it } from "vitest";
import { decodeFrame, encodeAnswer, encodeMessage } from "./wire.js";

const bytes = (...values: number[]) => new Uint8Array(values);
/** The bytes a message's first argument carries once read. */
const firstOf = (text: string) => new Uint8Array((decodeFrame(text) as unknown as { args: [ArrayBuffer] }).args[0]);

describe("messages on the wire", () => {
  it("come out as they went in, with or without an answer wanted", () => {
    expect(decodeFrame(encodeMessage("room:join", [{ code: "KXBW", name: "Ana \u2028 😀" }], 7))).toEqual({
      event: "room:join",
      args: [{ code: "KXBW", name: "Ana \u2028 😀" }],
      id: 7,
    });
    expect(decodeFrame(encodeMessage("ping", []))).toEqual({ event: "ping", args: [] });
    expect(decodeFrame(encodeAnswer(7, { ok: true }))).toEqual({ answerTo: 7, reply: { ok: true } });
  });

  it("carry binary of any length, from any kind of view, as an ArrayBuffer", () => {
    for (let length = 0; length <= 9; length++) {
      const audio = Uint8Array.from({ length }, (_, i) => (i * 97 + 200) % 256);
      const frame = decodeFrame(encodeMessage("chat:voice", [{ audio, ms: 5 }]));
      const got = (frame as { args: Array<{ audio: ArrayBuffer; ms: number }> }).args[0]!;
      expect(got.audio).toBeInstanceOf(ArrayBuffer);
      expect([...new Uint8Array(got.audio)]).toEqual([...audio]);
      expect(got.ms).toBe(5);
    }
    // Part of a bigger buffer: only that part.
    expect([...firstOf(encodeMessage("x", [bytes(1, 2, 3, 4, 5).subarray(1, 3)]))]).toEqual([2, 3]);
    expect([...firstOf(encodeMessage("x", [bytes(255, 0, 128).buffer]))]).toEqual([255, 0, 128]);
  });

  it("writes binary as ordinary base64", () => {
    expect(encodeMessage("x", [bytes(77, 97, 110), bytes(77, 97), bytes(77)])).toBe('["x",[{"$bin":"TWFu"},{"$bin":"TWE="},{"$bin":"TQ=="}]]');
  });

  it("carry the largest voice message in good time", () => {
    const audio = new Uint8Array(400_000).map((_, i) => i * 7);
    const started = Date.now();
    expect(firstOf(encodeMessage("chat:voice", [audio]))).toEqual(audio);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it.each([
    "", "hello", "5", "null", "{}", "[]", "[null]", '["x"]', '["x",{}]', '["x",[],"id"]', '["x",[],1.5]', '["x",[],null]', "[{},[]]",
    '["x",[{"$bin":"a"}]]', '["x",[{"$bin":"!!!!"}]]', "[".repeat(200_000),
  ])("is null for what isn't a message: %.30s", (text) => {
    expect(decodeFrame(text)).toBeNull();
  });
});

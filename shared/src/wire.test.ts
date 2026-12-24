import { describe, expect, it } from "vitest";
import { decodeFrame, encodeAnswer, encodeMessage, eventIn } from "./wire.js";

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
    expect([...firstOf(encodeMessage("chat:voice", [bytes(1, 2, 3, 4, 5).subarray(1, 3)]))]).toEqual([2, 3]);
    expect([...firstOf(encodeMessage("chat:voice", [bytes(255, 0, 128).buffer]))]).toEqual([255, 0, 128]);
  });

  it("writes binary as ordinary base64", () => {
    expect(encodeMessage("chat:voice", [bytes(77, 97, 110), bytes(77, 97), bytes(77)])).toBe('["chat:voice",[{"$bin":"TWFu"},{"$bin":"TWE="},{"$bin":"TQ=="}]]');
  });

  it("carry the largest voice message in good time", () => {
    const audio = new Uint8Array(400_000).map((_, i) => i * 7);
    const started = Date.now();
    expect(firstOf(encodeMessage("chat:voice", [audio]))).toEqual(audio);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it.each(['{"$bin":"!!!!"}', '{"$bin":"AAAA"}', '{"\\u0024bin":"!!!!"}', '{"\\u0024bin":"AAAA"}'])(
    "in a move, %s is the same plain data at every end, so a player can't send one the others can't read",
    (sneaky) => {
      const read = decodeFrame(`["game:move",[{"action":{"type":"roll","x":${sneaky}}}],1]`) as { args: unknown[] };
      expect(read.args[0]).toEqual({ action: { type: "roll", x: JSON.parse(sneaky) } });
      // Passed on by the server, then sent back in a browser's copy of the game.
      const heard = decodeFrame(encodeMessage("game:move", read.args)) as { args: unknown[] };
      expect(heard.args).toEqual(read.args);
      expect(decodeFrame(encodeAnswer(2, read.args))).toEqual({ answerTo: 2, reply: read.args });
    },
  );

  it("say what they are before they are read", () => {
    expect(eventIn(encodeMessage("room:addBot", [], 3))).toBe("room:addBot");
    expect(eventIn(encodeMessage("ping", []))).toBe("ping");
    for (const other of [encodeAnswer(1, {}), "", "x", ' ["ping",[]]', '["pi\\u006eg",[]]', `["${"a".repeat(60)}",[]]`]) expect(eventIn(other)).toBeNull();
  });

  it.each([
    "", "hello", "5", "null", "{}", "[]", "[null]", '["x"]', '["x",{}]', '["x",[],"id"]', '["x",[],1.5]', '["x",[],null]', "[{},[]]",
    '["chat:voice",[{"$bin":"a"}]]', '["chat:voice",[{"$bin":"!!!!"}]]', "[".repeat(200_000),
  ])("is null for what isn't a message: %.30s", (text) => {
    expect(decodeFrame(text)).toBeNull();
  });
});

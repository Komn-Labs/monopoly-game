import { describe, expect, it } from "vitest";
import { MAX_VOICE_BYTES, MAX_VOICE_MS } from "@game/shared";
import { VOICE_BITS_PER_SECOND, formatDuration, microphoneProblem, pickRecordingType } from "./voiceRecorder.js";

describe("recording a voice message", () => {
  it("picks the first kind the browser can record, or none", () => {
    expect(pickRecordingType(() => true)).toBe("audio/webm;codecs=opus");
    expect(pickRecordingType((kind) => kind === "audio/mp4")).toBe("audio/mp4");
    expect(pickRecordingType(() => false)).toBeUndefined();
  });

  it("keeps the longest recording well under the size the server takes", () => {
    const bytes = (VOICE_BITS_PER_SECOND / 8) * ((MAX_VOICE_MS + 1000) / 1000);
    expect(bytes).toBeLessThan(MAX_VOICE_BYTES / 2);
  });

  it("shows how long it has run as minutes and seconds", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(7400)).toBe("0:07");
    expect(formatDuration(30_000)).toBe("0:30");
    expect(formatDuration(65_000)).toBe("1:05");
  });

  it("explains a blocked or missing microphone in words", () => {
    expect(microphoneProblem(new DOMException("no", "NotAllowedError"))).toContain("blocked");
    expect(microphoneProblem(new DOMException("none", "NotFoundError"))).toContain("No microphone");
    expect(microphoneProblem(new Error("x"))).toBe("Couldn't start the microphone");
  });
});

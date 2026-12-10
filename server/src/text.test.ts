import { describe, expect, it } from "vitest";
import { cleanChat, cleanName } from "./text.js";

describe("cleaning a name", () => {
  it("trims and squeezes spaces of every kind", () => {
    expect(cleanName("  Ana   Lee ")).toBe("Ana Lee");
    expect(cleanName("Ana  Lee\t\n")).toBe("Ana Lee");
  });

  it("removes characters that change nothing you can see, or the order text is shown in", () => {
    expect(cleanName("A​n‍a")).toBe("Ana");
    expect(cleanName("‮Ana‬")).toBe("Ana");
    expect(cleanName("⁦Ana⁩﻿")).toBe("Ana");
    expect(cleanName("An\u0000a\u0007")).toBe("Ana");
    expect(cleanName("Ana Lee")).toBe("AnaLee");
  });

  it("makes the same name typed two ways one name", () => {
    expect(cleanName("José")).toBe(cleanName("José"));
  });

  it("can come out empty", () => {
    expect(cleanName("​‮  \u0000")).toBe("");
  });
});

describe("cleaning a chat message", () => {
  it("turns line breaks and control characters into spaces", () => {
    expect(cleanChat("a\nb\r\nc\td\u0000e")).toBe("a b c d e");
  });

  it("removes direction overrides and zero-width spaces, but keeps emoji joined", () => {
    expect(cleanChat("‮gnp.exe‬")).toBe("gnp.exe");
    expect(cleanChat("a​b﻿c")).toBe("abc");
    expect(cleanChat("👨‍👩‍👧")).toBe("👨‍👩‍👧");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CHAT_LENGTH, REPORT_MESSAGES, type ChatMessage } from "@game/shared";
import { REPORTS_PER_MINUTE, SAME_REPORT_MS, SentReports, WATCHERS_REPORTS_PER_MINUTE, discordMessage, discordReports, type Report } from "./reports.js";

const ADDRESS = "https://discord.example/api/webhooks/1/secret-token";
const message = (id: number, text: string): ChatMessage => ({ id, from: "b", name: "Ben", text, at: Date.UTC(2026, 11, 25, 9, id) });
const report = (change: Partial<Report> = {}): Report => ({
  reason: "bullying",
  name: "Ben",
  by: "Ana",
  room: { code: "KXBW", visibility: "public", started: true },
  messages: [message(1, "hello"), message(2, "you fool")],
  ...change,
});
const embed = (change: Partial<Report> = {}) => (discordMessage(report(change)) as { embeds: Array<{ title: string; description: string; fields: Array<{ value: string }> }> }).embeds[0]!;

describe("a report as Discord gets it", () => {
  it("says why, who, by whom, where and what was said, with a mark on the reported message", () => {
    const messages = [message(1, "hello"), message(2, "you fool")];
    const shown = embed({ messages, about: messages[1] });
    expect(shown.title).toBe("Insults or bullying");
    expect(shown.fields.map((field) => field.value)).toEqual(["`Ben`", "`Ana`", "KXBW (public, playing)"]);
    expect(shown.description).toBe("```\n  09:01  hello\n► 09:02  you fool\n```");
  });

  it("a voice message is only named, and no messages at all is said", () => {
    const voice = { ...message(1, ""), voice: { mime: "audio/webm", ms: 7_200, audio: new Uint8Array([1]) } };
    expect(embed({ messages: [voice] }).description).toContain("(voice message, 7 s)");
    expect(embed({ messages: [] }).description).toBe("They have written nothing in the chat.");
    expect(embed({ by: null }).fields[1]!.value).toBe("Someone watching");
  });

  it("what a player wrote calls nobody and stays inside the code marks", () => {
    expect(discordMessage(report())).toMatchObject({ allowed_mentions: { parse: [] } });
    const shown = embed({ name: "`Ben`", messages: [message(1, "``` @everyone https://bad.example")] });
    expect(shown.description.match(/```/g)).toHaveLength(2);
    expect(shown.fields[0]!.value).toBe("`'Ben'`");
  });

  it("always fits what Discord takes, and never cuts an emoji in half", () => {
    const long = Array.from({ length: REPORT_MESSAGES }, (_, i) => message(i, "😀".repeat(MAX_CHAT_LENGTH)));
    const { description } = embed({ messages: long, about: long[0] });
    expect(description.length).toBeLessThanOrEqual(4_096);
    expect(description).not.toMatch(/\p{Surrogate}/u);
  });
});

describe("sending a report", () => {
  const errors: unknown[][] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    errors.length = 0;
    vi.spyOn(console, "error").mockImplementation((...what) => void errors.push(what));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  /** Answers with these, one after the other, then with the last again and again. */
  const answering = (...answers: Array<[number, object?]>) =>
    vi.fn(async (..._: Parameters<typeof fetch>) => {
      const [status, body = {}] = answers.length > 1 ? answers.shift()! : answers[0]!;
      return Response.json(body, { status });
    });
  const send = async (ask: typeof fetch) => {
    const sending = discordReports(ADDRESS, ask)!(report());
    await vi.runAllTimersAsync();
    return sending;
  };

  it("asks Discord to answer once the message is there", async () => {
    const ask = answering([200]);
    expect(await send(ask)).toBe(true);
    expect(ask.mock.calls[0]![0]).toBe(`${ADDRESS}?wait=true`);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("tries once more when Discord is busy or broken for a moment, and only then", async () => {
    for (const first of [[429, { retry_after: 0.6 }], [503]] as Array<[number, object?]>) {
      const ask = answering(first, [200]);
      expect(await send(ask)).toBe(true);
      expect(ask).toHaveBeenCalledTimes(2);
    }
    for (const [answer, times] of [[[404], 1], [[429, { retry_after: 600 }], 1], [[429], 1], [[500], 2]] as Array<[[number, object?], number]>) {
      const ask = answering(answer);
      expect(await send(ask)).toBe(false);
      expect(ask).toHaveBeenCalledTimes(times);
    }
  });

  it("writes nothing of the report or the address to the logs", async () => {
    await send(answering([404]));
    await send(vi.fn(async () => { throw new TypeError(`can't reach ${ADDRESS}`); }));
    expect(errors).toHaveLength(2);
    expect(JSON.stringify(errors)).not.toMatch(/Ben|Ana|fool|KXBW|secret|discord/i);
  });

  it("sends no more than REPORTS_PER_MINUTE for the whole game", async () => {
    const ask = answering([200]);
    const sendReport = discordReports(ADDRESS, ask)!;
    for (let i = 0; i < REPORTS_PER_MINUTE; i++) expect(await sendReport(report())).toBe(true);
    expect(await sendReport(report())).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(await sendReport(report())).toBe(true);
    expect(ask).toHaveBeenCalledTimes(REPORTS_PER_MINUTE + 1);
  });

  it("keeps part of those for players: people watching can't use them all up", async () => {
    const ask = answering([200]);
    const sendReport = discordReports(ADDRESS, ask)!;
    const results = async (by: string | null, times: number) => {
      const all = [];
      for (let i = 0; i < times; i++) all.push(await sendReport(report({ by })));
      return all.filter(Boolean).length;
    };
    expect(await results(null, 30)).toBe(WATCHERS_REPORTS_PER_MINUTE);
    expect(await results("Ana", 30)).toBe(REPORTS_PER_MINUTE - WATCHERS_REPORTS_PER_MINUTE);
    vi.advanceTimersByTime(60_000);
    // Players may use all of them.
    expect(await results("Ana", 30)).toBe(REPORTS_PER_MINUTE);
    // The team can see that some were refused: once a minute, without a word of what was in them.
    expect(errors.filter((line) => JSON.stringify(line).includes("refused"))).toHaveLength(2);
    expect(JSON.stringify(errors)).not.toMatch(/Ana|Ben/);
  });

  it("an address that isn't one never stops the game from starting", () => {
    expect(discordReports("not an address")).toBeUndefined();
    expect(JSON.stringify(errors)).not.toContain("not an address");
  });
});

describe("the same report again", () => {
  it("is sent once, also when both come at once, and again after a while: it can be about something new", async () => {
    let now = 0;
    const reports = new SentReports(() => now);
    const send = vi.fn(async () => true);
    expect(await Promise.all([reports.once("a", send), reports.once("a", send)])).toEqual([true, true]);
    now = SAME_REPORT_MS - 1;
    expect(await reports.once("a", send)).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    await reports.once("b", send);
    expect(send).toHaveBeenCalledTimes(2);
    now = SAME_REPORT_MS;
    expect(await reports.once("a", send)).toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
    now = 3 * SAME_REPORT_MS;
    await reports.once("c", send);
    expect(reports.size).toBe(1); // the old ones are forgotten
  });

  it("can be tried again when it didn't arrive or was refused", async () => {
    const reports = new SentReports();
    expect(await reports.once("a", async () => false)).toBe(false);
    await expect(reports.once("a", async () => { throw new Error("too many"); })).rejects.toThrow("too many");
    expect(await reports.once("a", async () => true)).toBe(true);
  });
});

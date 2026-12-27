/**
 * Passes players' reports on to the people who run the game (SPEC.md Part 2,
 * C4): a message in their private Discord channel, through a webhook. Nothing
 * of a report is kept here or written to the logs: not the names, not what was
 * said, not the webhook's address. worker.ts gives it the address; the rest of
 * the server only knows a function that sends a report.
 * https://docs.discord.com/developers/resources/webhook#execute-webhook
 */
import { REPORT_REASONS, type ChatMessage, type ReportReason, type Room } from "@game/shared";

export interface Report {
  reason: ReportReason;
  /** The reported player's name. */
  name: string;
  /** Who reports them; null: someone watching. */
  by: string | null;
  room: Pick<Room, "code" | "visibility" | "started">;
  /** The reported player's latest messages, oldest first. */
  messages: readonly ChatMessage[];
  /** The one the report is about, if it is about one; also in `messages`. */
  about?: ChatMessage;
}

/** Whether the report has arrived. Never rejects. */
export type SendReport = (report: Report) => Promise<boolean>;

const GIVE_UP_MS = 5_000;
const LONGEST_WAIT_MS = 3_000;
/** Of the whole game in a minute, so that a program can't fill the channel; Discord takes about 30. */
export const REPORTS_PER_MINUTE = 20;
/** Of those, the most from people watching: anyone with a room's code can watch, so the rest is kept for players. */
export const WATCHERS_REPORTS_PER_MINUTE = 10;
/** Discord takes 4,096 characters: ten messages of this length with their times. */
const MAX_LINE = 370;

/** Players' own words, inside code marks: no links, mentions or formatting come of them, and they can't end the marks. */
const plain = (text: string): string => text.replaceAll("`", "'");
const shortened = (text: string): string => (text.length > MAX_LINE ? `${[...text].slice(0, MAX_LINE / 2 - 1).join("")}…` : text);

function lineOf(message: ChatMessage, about: ChatMessage | undefined): string {
  const said = message.voice ? `(voice message, ${Math.round(message.voice.ms / 1000)} s)` : shortened(plain(message.text));
  return `${message === about ? "►" : " "} ${new Date(message.at).toISOString().slice(11, 16)}  ${said}`;
}

/** The report as Discord takes it. */
export function discordMessage({ reason, name, by, room, messages, about }: Report): object {
  const lines = messages.length > 0 ? `\`\`\`\n${messages.map((message) => lineOf(message, about)).join("\n")}\n\`\`\`` : "They have written nothing in the chat.";
  return {
    username: "Player reports",
    // Nobody is called by what a player wrote.
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: REPORT_REASONS[reason],
        color: reason === "child" ? 0xd32f2f : 0xe0a030,
        description: lines,
        fields: [
          { name: "Reported player", value: `\`${plain(name)}\``, inline: true },
          { name: "Reported by", value: by === null ? "Someone watching" : `\`${plain(by)}\``, inline: true },
          { name: "Room", value: `${room.code} (${room.visibility}, ${room.started ? "playing" : "waiting"})`, inline: true },
        ],
        footer: { text: about ? "► the reported message. Times are UTC." : "Times are UTC." },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

/** For this long the same report again says nothing new. Not longer: what is said in the live chat leaves no trace here, so it can be about something else. */
export const SAME_REPORT_MS = 10 * 60_000;

/**
 * Reports that say nothing new are sent once: the team has just had the first.
 * Remembers which were sent (never what they said). One that didn't arrive is
 * forgotten, so it can be tried again.
 */
export class SentReports {
  /** In the order they were sent. */
  private readonly sent = new Map<string, { at: number; arrives: Promise<boolean> }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Whether the report has arrived, now or a moment ago. `key` is what makes it this report and no other. */
  once(key: string, send: () => Promise<boolean>): Promise<boolean> {
    for (const [old, { at }] of this.sent) {
      if (this.now() - at < SAME_REPORT_MS) break;
      this.sent.delete(old);
    }
    const before = this.sent.get(key);
    if (before) return before.arrives;
    const arrives = send();
    this.sent.set(key, { at: this.now(), arrives });
    const forget = () => void this.sent.delete(key);
    arrives.then((arrived) => arrived || forget(), forget);
    return arrives;
  }

  get size(): number {
    return this.sent.size;
  }
}

export function discordReports(address: string, ask: typeof fetch = (...request) => fetch(...request)): SendReport | undefined {
  if (!URL.canParse(address)) {
    console.error("REPORT_WEBHOOK_URL is not a web address: players' reports can't be sent");
    return undefined;
  }
  const url = new URL(address);
  // Discord then answers only once the message is really there.
  url.searchParams.set("wait", "true");
  let sent: Array<{ at: number; watching: boolean }> = [];
  let warnedAt = -Infinity;

  /** How long to wait before trying again, null when it has arrived, or an error when trying again is no use. */
  const post = async (body: string): Promise<number | null> => {
    const answer = await ask(url.href, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(GIVE_UP_MS) });
    if (answer.ok) return null;
    if (answer.status >= 500) return 1_000;
    if (answer.status !== 429) throw new Error(`status ${answer.status}`);
    const seconds = Number(((await answer.json()) as { retry_after?: unknown }).retry_after);
    if (!(seconds * 1000 <= LONGEST_WAIT_MS)) throw new Error("status 429");
    return seconds * 1000;
  };

  return async (report) => {
    const now = Date.now();
    const watching = report.by === null;
    sent = sent.filter(({ at }) => now - at < 60_000);
    if (sent.length >= REPORTS_PER_MINUTE || (watching && sent.filter((one) => one.watching).length >= WATCHERS_REPORTS_PER_MINUTE)) {
      // The team should know that reports are lost, also real ones.
      if (now - warnedAt >= 60_000) {
        warnedAt = now;
        console.error(`Players' reports are refused: ${sent.length} were sent in the last minute`);
      }
      return false;
    }
    sent.push({ at: now, watching });
    try {
      const body = JSON.stringify(discordMessage(report));
      const wait = await post(body);
      if (wait === null) return true;
      await new Promise((done) => setTimeout(done, wait));
      if ((await post(body)) === null) return true;
      throw new Error("refused twice");
    } catch (error) {
      // Only what went wrong: an error's own text could hold the address.
      const why = error instanceof Error && /^(status \d+|refused twice)$/.test(error.message) ? error.message : (error as Error)?.name;
      console.error(`A player's report couldn't be sent: ${why}`);
      return false;
    }
  };
}

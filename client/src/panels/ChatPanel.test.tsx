/** The room's chat panel: the lines, who they are from, and the box to write in. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MAX_CHAT_LENGTH, PLAYER_COLORS, type ChatMessage, type ThemeId } from "@game/shared";
import type { ChatView } from "../game/gamePlaying.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { ChatPanel } from "./ChatPanel.js";

const message = (id: number, from: string, name: string, text: string): ChatMessage => ({ id, from, name, text, at: 1_700_000_000_000 + id });
const html = (messages: ChatMessage[]) => {
  const chat: ChatView = { messages, me: "a", send: async () => null, sendVoice: async () => null };
  return renderToStaticMarkup(<ChatPanel chat={chat} colorOf={(id) => (id === "a" ? "#f00" : undefined)} />);
};

describe("the chat panel", () => {
  it("says so when there are no messages, and has a box with the length limit", () => {
    const page = html([]);
    expect(page).toContain("No messages yet");
    expect(page).toContain(`maxLength="${MAX_CHAT_LENGTH}"`);
    expect(page).toContain('aria-label="Message"');
  });

  it("lists the messages in order, your own as You and the others by name", () => {
    const page = html([message(1, "b", "Ben", "hello"), message(2, "a", "Ana", "hi Ben")]);
    expect(page.indexOf("hello")).toBeLessThan(page.indexOf("hi Ben"));
    expect(page).toContain(">Ben<");
    expect(page).toContain(">You<");
    expect(page).not.toContain(">Ana<");
    expect(page).toContain('role="log"');
  });

  it("shows a message as plain text, never as markup", () => {
    const page = html([message(1, "b", "Ben", '<img src=x onerror="alert(1)"><b>hi</b>')]);
    expect(page).not.toContain("<img");
    expect(page).not.toContain("<b>hi");
    expect(page).toContain("&lt;img");
  });

  it("shows a voice message as something to play, with its length, and notes one whose sound isn't kept", () => {
    const voice = (audio: Uint8Array | null): ChatMessage => ({
      ...message(1, "b", "Ben", ""),
      voice: { mime: "audio/webm", ms: 7000, audio },
    });
    // On the server a blob address can't be made, so only the note and the length show here.
    const gone = html([voice(null)]);
    expect(gone).toContain("no longer available");
    expect(gone).toContain("0:07");
    expect(gone).not.toContain("<audio");
  });
});

describe("the chat of a game with pictures", () => {
  const chat: ChatView = { messages: [message(1, "a", "Ann", "Hi"), message(2, "b", "Bob", "Hello")], me: "a", send: async () => null, sendVoice: async () => null };
  const draw = (theme: ThemeId, title?: string) =>
    renderToStaticMarkup(
      <LookOf theme={theme}>
        <ChatPanel chat={chat} colorOf={(id) => PLAYER_COLORS[id === "a" ? 0 : 1]!.value} drawn title={title} />
      </LookOf>,
    );

  it("has a heading, and each player's portrait by their message", () => {
    const page = draw("city", "Chat");
    expect(page).toMatch(/<h2 class="panel-title chat__title">.*?Chat<\/h2>/s);
    expect(page.match(/class="portrait"/g)).toHaveLength(2);
    expect(page).not.toContain("chat__piece");
  });

  it("keeps the pieces in the waiting room, which has a heading of its own", () => {
    const page = draw("city");
    expect(page).not.toContain("chat__title");
    expect(page.match(/chat__piece/g)).toHaveLength(2);
    expect(page).not.toContain("portrait");
  });
});

describe("blocking and reporting in the chat", () => {
  const safety = { people: [{ id: "b", name: "Ben" }], blocked: new Set<string>(), setBlocked: () => {}, report: async () => null };
  const page = (people = safety.people) => {
    const messages = [message(1, "a", "Ana", "hi"), message(2, "b", "Ben", "hello"), message(3, "bot", "Rob", "gl")];
    return renderToStaticMarkup(<ChatPanel chat={{ messages, me: "a", send: async () => null, sendVoice: async () => null, safety: { ...safety, people } }} colorOf={() => undefined} />);
  };

  it("is on each message of another person, not on your own or a bot's, and in one place for everyone", () => {
    expect(page().match(/aria-label="Block or report [^"]*"/g)).toEqual(['aria-label="Block or report Ben"']);
    expect(page()).toContain("Block or report a player");
  });

  it("is left out when nobody else is a person", () => {
    expect(page([])).not.toContain("Block or report");
  });
});

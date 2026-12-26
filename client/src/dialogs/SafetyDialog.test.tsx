import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REPORT_REASONS, type ChatMessage } from "@game/shared";
import { CONTACT } from "../contact.js";
import { NotSent, SafetyDialog, type SafetyStep } from "./SafetyDialog.js";

const ben = { id: "b", name: "Ben" };
const message: ChatMessage = { id: 1, from: "b", name: "Ben", text: "<b>rude</b>", at: 1 };
const page = (start: SafetyStep, blocked: string[] = [], people = [ben]) =>
  renderToStaticMarkup(<SafetyDialog safety={{ people, blocked: new Set(blocked), setBlocked: () => {}, report: async () => null }} start={start} onClose={() => {}} />);

describe("the window to block or report a player", () => {
  it("lists everyone with Block, or Unblock, and Report", () => {
    expect(page({ kind: "people" })).toMatch(/aria-label="Block Ben".*aria-label="Report Ben"/);
    expect(page({ kind: "people" }, ["b"])).toContain('aria-label="Unblock Ben"');
    expect(page({ kind: "people" }, [], [])).toContain("nobody else here");
  });

  it("from a message, shows it as plain text and offers both", () => {
    const shown = page({ kind: "person", person: ben, message });
    expect(shown).toContain("&lt;b&gt;rude");
    expect(shown).toContain("Block Ben");
    expect(shown).toContain("Report this message");
  });

  it("asks for a reason before a report can be sent, and says what is sent", () => {
    const shown = page({ kind: "report", person: ben, message });
    for (const reason of Object.values(REPORT_REASONS)) expect(shown).toContain(reason);
    expect(shown).toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(shown).toContain("last 10 written messages");
    expect(shown).toContain("Block Ben too");
    expect(page({ kind: "report", person: ben }, ["b"])).not.toContain("Block Ben too");
  });

  it("when a report didn't arrive, says why and gives another way to reach us", () => {
    const shown = renderToStaticMarkup(<NotSent why="Too many reports were sent" />);
    expect(shown).toContain("Too many reports were sent. If");
    expect(shown).toContain(`mailto:${CONTACT}`);
  });
});

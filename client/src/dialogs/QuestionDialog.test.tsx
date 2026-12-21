import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { QuestionDialog } from "./QuestionDialog.js";

// The window remembers what had the focus, to give it back; these tests have no page.
beforeAll(() => void vi.stubGlobal("document", { activeElement: null }));
afterAll(() => void vi.unstubAllGlobals());

const question = { title: "Start a new game?", text: ["It will be lost.", "Really."], stay: "Keep playing", go: "Start a new game" };
const html = (busy: boolean) => renderToStaticMarkup(<QuestionDialog question={question} busy={busy} onGo={() => {}} onClose={() => {}} />);

describe("the question window", () => {
  it("asks, says what happens, and puts the safe answer first", () => {
    const shown = html(false);
    expect(shown).toContain('role="alertdialog"');
    expect(shown).toContain("<p>It will be lost.</p><p>Really.</p>");
    expect(shown.indexOf("Keep playing")).toBeGreaterThan(0);
    expect(shown.indexOf("Keep playing")).toBeLessThan(shown.lastIndexOf("Start a new game"));
    expect(shown).not.toContain("disabled");
  });

  it("lets only the safe answer be given while a move is playing", () => {
    expect(html(true)).toMatch(/<button type="button" class="roll-button">Keep playing/);
    expect(html(true)).toMatch(/question__go" disabled="">Start a new game/);
  });
});

describe("the browser's own question boxes", () => {
  it("are used nowhere on the page", () => {
    const src = join(import.meta.dirname, "..");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
    expect(files.length).toBeGreaterThan(50);
    const using = files.filter((file) => /\b(window\.)(confirm|alert|prompt)\b|(?<![\w.])(confirm|alert|prompt)\(/.test(readFileSync(join(src, file), "utf8")));
    expect(using).toEqual([]);
  });
});

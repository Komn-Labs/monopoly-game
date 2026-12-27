/** The privacy policy, the terms, and the window that asks to accept them. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CHAT_HISTORY, REPORT_REASONS } from "@game/shared";
import { COUNTED_DAYS } from "../game/counted.js";
import { MIN_AGE } from "../game/terms.js";
import { CountedDialog } from "./CountedDialog.js";
import { LegalPage } from "./LegalPage.js";
import { CONTACT } from "../contact.js";
import { WHO } from "./LegalText.js";
import { TermsDialog } from "./TermsDialog.js";

const page = (name: "privacy" | "terms") => renderToStaticMarkup(<LegalPage name={name} />);

describe("the pages to read", () => {
  it("each say what they are, who runs the game, how to reach them and since when, with the way back and to the other", () => {
    for (const [name, title] of [["privacy", "Privacy policy"], ["terms", "Terms of use"]] as const) {
      const html = page(name);
      expect(html).toContain(`<h1>${title}</h1>`);
      for (const part of [WHO, `mailto:${CONTACT}`, "Last changed:", 'href="/"', 'href="/privacy"', 'href="/terms"']) expect(html).toContain(part);
    }
  });

  it("the policy gives the numbers the game really uses", () => {
    expect(page("privacy")).toContain(`latest ${CHAT_HISTORY},`);
    expect(page("privacy")).toContain(`under ${MIN_AGE}`);
  });

  it("the policy says what the people who run the game can see (the admin page)", () => {
    expect(page("privacy")).toMatch(/can see the rooms that are open now, also private ones/);
  });

  it("the policy says what is counted", () => {
    expect(page("privacy")).toMatch(/how many rooms are opened each day.*If a page that is online breaks, it tells our server that it did/);
  });

  it("the terms name the report for a child in danger as the chat does", () => {
    expect(page("terms")).toContain(REPORT_REASONS.child);
    expect(page("terms")).toMatch(/sexual abuse or exploitation of children/);
  });
});

describe("counting a player when they come back", () => {
  it("is asked with two buttons that look the same, and says that a no changes nothing", () => {
    const html = renderToStaticMarkup(<CountedDialog onAnswer={() => {}} />);
    const buttons = [...html.matchAll(/<button type="button" class="dark-button">([^<]*)</g)].map(([, says]) => says);
    expect(buttons).toEqual(["No, thanks", "Yes, count me"]);
    expect(html).toContain("You can play just the same if you say no.");
  });

  it("can be changed in the policy, which says how long it is kept", () => {
    const html = page("privacy");
    expect(html).toContain("You haven’t said yes, so we don’t count you when you come back.");
    expect(html).toContain("Count me</button>");
    expect(html).toContain("at most 13 months");
    expect(COUNTED_DAYS).toBe(395);
  });
});

describe("accepting the terms before playing online", () => {
  it("needs the box ticked, which it never is by itself, and leaves a way out", () => {
    const html = renderToStaticMarkup(<TermsDialog onAnswer={() => {}} />);
    expect(html).toContain(`I am ${MIN_AGE} or older`);
    expect(html).not.toContain("checked");
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(html).toContain("Not now");
  });

  it("opens either text inside it", () => {
    expect(renderToStaticMarkup(<TermsDialog onAnswer={() => {}} reading="privacy" />)).toContain("In short");
  });
});

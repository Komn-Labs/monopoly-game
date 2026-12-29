import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { AwaySummary } from "../game/awaySummary.js";
import { AwaySheet } from "./AwaySheet.js";

const summary = (change: Partial<AwaySummary> = {}): AwaySummary => ({ lines: [], debts: [], offers: [], turn: { mine: false, text: "It is Bob’s turn", until: null }, ...change });
const render = (s: AwaySummary) => renderToStaticMarkup(<AwaySheet summary={s} onClose={() => {}} />);

describe("AwaySheet", () => {
  it("says what happened, the offers that wait, and whose turn it is, with the time left when it is yours", () => {
    const html = render(summary({ lines: ["Bob bought Mudbrook for $60"], debts: ["Bob owes you $80"], offers: ["Bob offered you a trade"], turn: { mine: true, text: "It is your turn", until: Date.now() + 41_900 } }));
    expect(html).toContain("While you were away");
    expect(html).toContain("Bob bought Mudbrook for $60");
    expect(html).toContain("Bob owes you $80");
    expect(html).toContain("Waiting for your answer");
    expect(html).toContain("It is your turn");
    expect(html).toContain("42 s left");
    expect(html).toContain("Back to the game");
  });

  it("is only the turn when nothing else happened", () => {
    const html = render(summary());
    expect(html).not.toContain("away__lines");
    expect(html).toContain("It is Bob’s turn");
  });

  it("keys a line by its place too: lines that read the same (two jail trips, two offers) would otherwise share a key", () => {
    const source = readFileSync(new URL("./AwaySheet.tsx", import.meta.url), "utf8");
    expect(source).toContain("key={`${i}-${line}`}");
    expect(source).toContain("key={`${i}-${offer}`}");
    // And two equal lines still render both.
    const html = render(summary({ lines: ["Bob went to jail", "Bob went to jail"] }));
    expect(html.match(/Bob went to jail/g)).toHaveLength(2);
  });
});

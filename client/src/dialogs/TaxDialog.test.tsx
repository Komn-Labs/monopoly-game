/** Income Tax: in Model city one card with both ways to pay on it, in General the buttons beside the dice. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS, applyAction, availableActions, createGame, isTurnActionType, tileNamed, type GameState, type ThemeId } from "@game/shared";
import { ActionBar } from "../game/ActionBar.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { TaxDialog } from "./TaxDialog.js";
import { TileDetails } from "./TileDetails.js";

const INCOME_TAX = tileNamed("Income Tax");

/** Ann stands on Income Tax, having received this much since her last turn. */
function onTax(incomeThisRound: number): GameState {
  const state = createGame({
    players: ["Ann", "Bob"].map((name, i) => ({ id: name.toLowerCase(), name, color: PLAYER_COLORS[i]!.value })),
    seed: "tax",
  });
  return {
    ...state,
    players: state.players.map((p) => (p.id === "ann" ? { ...p, incomeThisRound, position: INCOME_TAX } : p)),
    turn: { ...state.turn, stage: { type: "awaitingTaxChoice", tileIndex: INCOME_TAX } },
  };
}

const draw = (what: ReactElement, theme: ThemeId = "city") => renderToStaticMarkup(<LookOf theme={theme}>{what}</LookOf>);
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(([, attributes, inside]) => words(inside!) + (/\sdisabled/.test(attributes!) ? " (off)" : ""));
const actions = (state: GameState) => availableActions(state, "ann").filter(isTurnActionType);
const dialog = (state: GameState, offline = false) => draw(<TaxDialog state={state} available={actions(state)} offline={offline} onAct={() => {}} />);
const bar = (state: GameState, theme: ThemeId) =>
  draw(
    <ActionBar state={state} available={actions(state)} busy={false} rolling={false} readingCard={false} dialogOpen color="#f00" onAct={() => {}} onBlocked={() => {}} nudge={0} />,
    theme,
  );

describe("the Income Tax card in Model city", () => {
  it("asks which costs less, with both ways to pay at its foot", () => {
    const html = dialog(onTax(480));
    expect(words(html)).toBe(
      "Ann , choose how to pay. Income Tax Pay $200 or 10% of the money you received since your last turn. Which costs less? Pay $200 Pay 10% of income",
    );
    expect(buttons(html.slice(html.indexOf("tax-card__foot")))).toEqual(["Pay $200", "Pay 10% of income"]);
  });

  it("never gives away what 10% comes to, or how it is worked out", () => {
    expect(words(dialog(onTax(480)))).toBe(words(dialog(onTax(2500))));
    expect(dialog(onTax(480))).not.toMatch(/worked out|Counts|\$48/);
  });

  it("waits while the connection is lost", () => {
    expect(buttons(dialog(onTax(480), true))).toEqual(["Pay $200 (off)", "Pay 10% of income (off)"]);
  });

  it("is gone once the tax is paid", () => {
    const paid = applyAction(onTax(480), "ann", { type: "payTaxFlat" });
    expect(paid.ok && dialog(paid.state)).toBe("");
  });

  it("is the only place with the buttons; General keeps them beside the dice", () => {
    expect(buttons(bar(onTax(480), "city"))).toEqual([]);
    expect(buttons(bar(onTax(480), "general")).slice(0, 2)).toEqual(["Pay $200", "Pay 10% of income"]);
  });

  it("opens without its buttons when the tile is clicked", () => {
    vi.stubGlobal("document", { activeElement: null });
    const open = (name: string) => draw(<TileDetails tileIndex={tileNamed(name)} view={onTax(480)} onClose={() => {}} />);
    const html = open("Income Tax");
    expect(html).toContain('class="tax-card ');
    expect(html).toContain('aria-label="Close"');
    expect(html).not.toContain("tax-card__foot");
    expect(words(html)).toContain("10% of the money you received since your last turn, to the bank: you choose.");
    expect(open("Luxury Tax")).not.toContain('class="tax-card ');
    vi.unstubAllGlobals();
  });
});

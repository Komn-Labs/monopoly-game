/** The window to buy a place: in Model city one card with its buttons at the foot, in General the card with the buttons under it. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLAYER_COLORS, availableActions, createGame, isTurnActionType, tileNamed, type GameState, type ThemeId } from "@game/shared";
import { LookOf } from "../themes/ThemeRoot.js";
import { BuyDialog, WatchedSale } from "./BuyDialog.js";

/** Ann stands on a place nobody owns, with this much money. */
function landed(place: string, cash = 1500, auctions = true): GameState {
  const state = createGame({
    players: ["Ann", "Bob"].map((name, i) => ({ id: name.toLowerCase(), name, color: PLAYER_COLORS[i]!.value })),
    settings: { auctions },
    seed: "buy",
  });
  const tileIndex = tileNamed(place);
  return {
    ...state,
    players: state.players.map((p) => (p.id === "ann" ? { ...p, cash, position: tileIndex } : p)),
    turn: { ...state.turn, stage: { type: "awaitingBuyDecision", tileIndex } },
  };
}

const draw = (state: GameState, theme: ThemeId = "city") =>
  renderToStaticMarkup(
    <LookOf theme={theme}>
      <BuyDialog state={state} available={availableActions(state, "ann").filter(isTurnActionType)} onAct={() => {}} />
    </LookOf>,
  );
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(([, attributes, inside]) => words(inside!) + (attributes!.includes("disabled") ? " (off)" : ""));

describe("the card to buy in Model city", () => {
  it("has both buttons at its foot, inside the card", () => {
    const html = draw(landed("Honey Way"));
    const card = html.slice(html.indexOf("<article"), html.indexOf("</article>"));
    expect(words(card)).toContain("Honey Way Price $270 No houses $23");
    expect(buttons(card.slice(card.indexOf("place-card__foot")))).toEqual(["Buy for $270", "Auction"]);
    expect(html).not.toContain("dialog__reason");
  });

  it("says who is asked, and what they have, to a screen reader", () => {
    expect(words(draw(landed("Honey Way")))).toMatch(/^Ann , buy this\? You have \$1,500\./);
  });

  it("can't be bought without the money, and says why", () => {
    const html = draw(landed("Honey Way", 90));
    expect(buttons(html)).toEqual(["Buy for $270 (off)", "Auction"]);
    expect(html).toMatch(/dialog__reason[^>]*>[^<]*\$90/);
  });

  it("doesn't speak of an auction in a game without them", () => {
    expect(buttons(draw(landed("Honey Way", 1500, false)))).toEqual(["Buy for $270", "Don’t buy"]);
  });

  it("is the same for a station and a utility", () => {
    for (const [place, price] of [["North Station", 200], ["Water Works", 150]] as const) {
      expect(buttons(draw(landed(place)))).toEqual([`Buy for $${price}`, "Auction"]);
    }
  });
});

describe("the card the other players see", () => {
  const watched = (theme: ThemeId) =>
    renderToStaticMarkup(
      <LookOf theme={theme}>
        <WatchedSale state={landed("Honey Way")} tileIndex={tileNamed("Honey Way")} />
      </LookOf>,
    );

  it("is the same card, with who decides and nothing to press", () => {
    const html = watched("city");
    expect(words(html)).toMatch(/^Ann is deciding Honey Way Price \$270 No houses \$23/);
    expect(buttons(html)).toEqual([]);
    expect(html).not.toMatch(/autofocus/i);
  });

  it("isn't shown in General", () => {
    expect(watched("general")).toBe("");
  });
});

it("General keeps its own card, with the buttons under it", () => {
  const html = draw(landed("Honey Way"), "general");
  expect(html).not.toContain("place-card");
  expect(buttons(html)).toEqual(["Buy for $270", "🔨 Auction it"]);
});

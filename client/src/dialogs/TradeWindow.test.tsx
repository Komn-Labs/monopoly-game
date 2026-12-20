/** The two trade windows in Model city: "You give" and "You receive", with what the trade leads to. General keeps its own. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS, createGame, tileNamed, type GameState, type ThemeId, type TradeOffer } from "@game/shared";
import type { Viewer } from "../game/viewer.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { OfferDialog } from "./OfferDialog.js";
import { TradeDialog } from "./TradeDialog.js";

// The windows remember what had the focus, to give it back; these tests have no page.
beforeAll(() => void vi.stubGlobal("document", { activeElement: null }));
afterAll(() => void vi.unstubAllGlobals());

const draw = (what: ReactElement, theme: ThemeId = "city") => renderToStaticMarkup(<LookOf theme={theme}>{what}</LookOf>);
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
/** Each button as a player hears it, and "(off)" when it doesn't work now. */
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(([, attributes, inside]) => {
    const off = /\sdisabled|aria-disabled="true"/.test(attributes!);
    return (/aria-label="([^"]*)"/.exec(attributes!)?.[1] ?? words(inside!)) + (off ? " (off)" : "");
  });
/** One part of the window, by its class. */
const part = (html: string, name: string, nth = 0) => {
  const pieces = html.split(new RegExp(`(?=<\\w+ class="${name}[ "])`)).slice(1);
  return pieces[nth] ?? "";
};

/** Ann and Bob each have part of the orange set; Cas has nothing. Bob offers Ann $120 and Evergreen for Amber Hill. */
const offer: TradeOffer = {
  id: 1,
  from: "bob",
  to: "ann",
  give: { cash: 120, tiles: [tileNamed("Evergreen")], jailCards: 0 },
  get: { cash: 0, tiles: [tileNamed("Amber Hill")], jailCards: 0 },
};
function game(): GameState {
  const state = structuredClone(
    createGame({ players: ["Ann", "Bob", "Cas"].map((name, i) => ({ id: name.toLowerCase(), name, color: PLAYER_COLORS[i]!.value })), seed: "trade" }),
  );
  const own = (owner: string, name: string, buildings = 0, mortgaged = false) => {
    state.properties[tileNamed(name)] = { owner, buildings, mortgaged };
  };
  own("ann", "Amber Hill");
  own("ann", "North Station", 0, true);
  own("bob", "Sunset Boulevard");
  own("bob", "Citrus Court");
  own("bob", "Evergreen");
  own("bob", "Mudbrook", 1);
  own("bob", "Clayton Row", 1);
  return state;
}
const waiting = (): GameState => ({ ...game(), offers: [structuredClone(offer)], nextOfferId: 2 });

const build = (state = game(), theme?: ThemeId, answering?: TradeOffer) =>
  draw(<TradeDialog state={state} fromId="ann" initialPartnerId="bob" answering={answering} busy={false} onSend={() => {}} onClose={() => {}} />, theme);
const answer = (me: Viewer, theme?: ThemeId, state = waiting()) =>
  draw(<OfferDialog state={state} offer={state.offers[0]!} me={me} busy={false} onAnswer={() => {}} onChange={() => {}} onClose={() => {}} />, theme);

describe("building an offer in Model city", () => {
  it("has the player's own side on the left, with a line for each place and its price", () => {
    const html = build();
    expect(words(part(html, "deal__players"))).toMatch(/^Ann (\(You\) )?\$1,500 available Bob \$1,500 available/);
    expect(words(part(html, "deal__half", 0))).toMatch(/^You give Cash \$ \+10 \+50 \+100 Amber Hill \$180 North Station Mortgaged/);
    expect(words(part(html, "deal__half", 1))).toMatch(/^You receive Cash .* Evergreen \$300/);
  });

  it("says in the line's name what completes a set, and why a place can't be traded", () => {
    const all = buttons(build());
    expect(all).toContain("Amber Hill, completes Bob’s set");
    expect(all.find((b) => b.startsWith("Mudbrook"))).toMatch(/^Mudbrook, Mudbrook can(&#x27;|')t be traded: sell the buildings .*\(off\)$/);
    expect(all).toContain("Evergreen");
  });

  it("can trade with everyone else in the game", () => {
    expect(buttons(build()).filter((b) => b.startsWith("Trade with"))).toEqual(["Trade with Cas"]);
  });

  it("can't send nothing", () => {
    const html = build();
    expect(buttons(html).slice(-2)).toEqual(["Cancel", "Send offer (off)"]);
    expect(words(part(html, "deal__sum"))).toMatch(/^You give Nothing You receive Nothing Offer or ask for something/);
  });

  it("shows what it comes to: the cash after it, and whose set it completes", () => {
    const state = waiting();
    const html = build(state, "city", state.offers[0]);
    expect(words(part(html, "deal__players"))).toMatch(/\$1,500 → \$1,620 after Bob \$1,500 → \$1,380 after/);
    expect(words(part(html, "deal__sum"))).toMatch(/^You give Amber Hill Completes Bob’s orange set You receive Evergreen \$120 Change something to send it back/);
    // The other player is fixed, and the same offer can't go back.
    expect(buttons(html).filter((b) => b.startsWith("Trade with"))).toEqual([]);
    expect(buttons(html).slice(-2)).toEqual(["Back", "Send back (off)"]);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
  });
});

describe("answering an offer in Model city", () => {
  const halves = (html: string) => [0, 1].map((n) => words(part(html, "deal__half", n).split("</section>")[0]!));

  it("is told from the side of the player who answers", () => {
    const html = answer("ann");
    expect(words(html)).toMatch(/^An offer from Bob/);
    expect(halves(html)).toEqual(["You give Amber Hill $180 Completes Bob’s orange set", "You receive Cash $120 Evergreen $300"]);
    expect(buttons(html)).toEqual(["Close", "Decline", "Change offer", "Accept", "Answer later"]);
  });

  it("is turned round for the player who made it, who can only take it back", () => {
    const html = answer("bob");
    expect(words(html)).toMatch(/^Your offer to Ann/);
    expect(halves(html)).toEqual(["You give Cash $120 Evergreen $300", "You receive Amber Hill $180 Completes your orange set"]);
    expect(buttons(html)).toEqual(["Close", "Cancel this offer", "Close"]);
  });

  it("has names instead of You for someone who only looks", () => {
    const html = answer("cas");
    expect(halves(html)[0]).toMatch(/^Ann gives/);
    expect(halves(html)[1]).toMatch(/^Bob gives/);
    expect(words(html)).not.toMatch(/You|your/);
    expect(buttons(html)).toEqual(["Close", "Close"]);
  });

  it("has both players' buttons on one screen", () => {
    expect(words(answer(null))).toMatch(/^An offer from Bob/);
    expect(halves(answer(null))[0]).toMatch(/^You give Amber Hill/);
    expect(buttons(answer(null))).toEqual(["Close", "Decline", "Change offer", "Accept", "Bob: cancel this offer", "Answer later"]);
  });

  it("can't be accepted during an auction, and says why", () => {
    const state = waiting();
    state.turn.stage = { type: "auction", tileIndex: tileNamed("Goldfield"), highBid: 0, highBidderId: null };
    const html = answer("ann", "city", state);
    expect(buttons(html)).toContain("Accept (off)");
    expect(html).toContain("deal__note--problem");
    expect(words(html)).not.toContain("after");
  });
});

it("General keeps its own windows", () => {
  for (const html of [build(game(), "general"), answer("ann", "general")]) {
    expect(html).not.toContain("deal");
    expect(html).toContain("trade__columns");
  }
});

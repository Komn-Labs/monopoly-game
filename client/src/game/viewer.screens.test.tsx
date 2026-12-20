/**
 * Online, a screen plays one player and shows only that player's buttons;
 * on one screen (`me` null) every player's buttons show, as before.
 */
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CARDS, applyAction, availableActions, createGame, emptySide, isTurnActionType, tileNamed, type GameState } from "@game/shared";
import { AuctionDialog } from "../dialogs/AuctionDialog.js";
import { CardPopup } from "../dialogs/CardPopup.js";
import { OfferDialog } from "../dialogs/OfferDialog.js";
import { OffersPanel } from "../panels/OffersPanel.js";
import { ActionBar } from "./ActionBar.js";
import { NOBODY, type Viewer } from "./viewer.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
    { id: "c", name: "Cal", color: "#0f0" },
  ],
  seed: "viewer",
});

/** The words on each button, and whether it can be pressed. */
function buttons(element: ReactElement): string[] {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, , content]) => content!.replace(/<kbd.*<\/kbd>|<[^>]+>/g, ""));
}
const text = (element: ReactElement) => renderToStaticMarkup(element).replace(/<[^>]+>/g, " ");

// The offer window remembers what had the focus; there is no page in these tests.
const realDocument = globalThis.document;
beforeAll(() => {
  (globalThis as { document?: unknown }).document ??= { activeElement: null };
});
afterAll(() => {
  (globalThis as { document?: unknown }).document = realDocument;
});

describe("the action bar", () => {
  const bar = (waitingFor: string | null) => (
    <ActionBar
      state={game}
      available={waitingFor ? [] : availableActions(game, "a").filter(isTurnActionType)}
      busy={false}
      rolling={false}
      readingCard={false}
      dialogOpen={false}
      color="#f00"
      onAct={() => {}}
      onBlocked={() => {}}
      nudge={0}
      waiting={waitingFor && `Waiting for ${waitingFor}…`}
    />
  );

  it("on the player's own turn shows their buttons", () => {
    expect(buttons(bar(null))).toContain("Roll dice");
  });

  it("on someone else's turn shows no buttons, only who it waits for", () => {
    expect(buttons(bar("Ann"))).toEqual([]);
    expect(text(bar("Ann"))).toContain("Waiting for Ann…");
  });
});

describe("a drawn card", () => {
  const popup = <CardPopup card={{ kind: "drawn", playerId: "a", deck: "chance", cardId: 0 }} view={game} autoMs={5000} />;

  it("shows who drew it and what it says", () => {
    const shown = renderToStaticMarkup(popup);
    expect(shown).toContain("<strong>Ann</strong> drew a card");
    expect(shown).toContain(renderToStaticMarkup(<>{CARDS.chance[0]!.text}</>));
  });

  it("has nothing to press, and leaves everyone's keyboard alone: it closes at the same time for all", () => {
    expect(buttons(popup)).toEqual([]);
    expect(renderToStaticMarkup(popup)).not.toMatch(/autofocus|tabindex/i);
    // So a screen reader has to be told.
    expect(renderToStaticMarkup(popup)).toContain('role="alert"');
  });

  it("a flat tax says who pays and how much", () => {
    const tax = <CardPopup card={{ kind: "tax", playerId: "b", tileIndex: tileNamed("Luxury Tax") }} view={game} autoMs={5000} />;
    expect(text(tax).replace(/\s+/g, " ")).toMatch(/Bob has to pay .*Luxury Tax .*Pay \$100 to the bank\./);
    expect(buttons(tax)).toEqual([]);
  });
});

describe("the offer window", () => {
  const sent = applyAction(game, "a", { type: "offerTrade", to: "b", give: { ...emptySide(), cash: 10 }, get: emptySide() });
  if (!sent.ok) throw new Error(sent.reason);
  const state = sent.state;
  const offer = state.offers[0]!;
  const window = (me: Viewer) => (
    <OfferDialog state={state} offer={offer} me={me} busy={false} onAnswer={() => {}} onChange={() => {}} onClose={() => {}} />
  );

  it("on one screen shows both players' buttons, each naming its player", () => {
    expect(buttons(window(null))).toEqual([
      "Bob: Accept",
      "Bob: Change offer",
      "Bob: Decline",
      "Ann: cancel this offer",
      "Close, answer later",
    ]);
  });

  it("for the player it is made to: accept, change or decline, not cancel", () => {
    expect(buttons(window("b"))).toEqual(["Accept", "Change offer", "Decline", "Close, answer later"]);
  });

  it("for the player who made it: only cancel", () => {
    expect(buttons(window("a"))).toEqual(["Cancel this offer", "Close, answer later"]);
  });

  it("for anyone else: nothing to press but close", () => {
    expect(buttons(window("c"))).toEqual(["Close, answer later"]);
  });

  it("in the waiting list, only the sender can withdraw it", () => {
    const list = (me: Viewer) => (
      <OffersPanel
        view={state}
        news={[]}
        onDismissNews={() => {}}
        waitReason={null}
        onOpen={() => {}}
        canWithdraw={(o) => me === null || me === o.from}
        onWithdraw={() => {}}
      />
    );
    expect(buttons(list(null))).toEqual(["Open", "Withdraw"]);
    expect(text(list(null))).toContain("Bob to answer");
    expect(buttons(list("a"))).toEqual(["Open", "Withdraw"]);
    expect(buttons(list("b"))).toEqual(["Open"]);
  });
});

describe("an offer being read", () => {
  const sent = applyAction(game, "a", { type: "offerTrade", to: "b", give: { ...emptySide(), cash: 10 }, get: emptySide() });
  if (!sent.ok) throw new Error(sent.reason);
  const list = (beingRead: boolean) =>
    text(
      <OffersPanel
        view={sent.state}
        news={[]}
        onDismissNews={() => {}}
        waitReason={null}
        onOpen={() => {}}
        isBeingRead={() => beingRead}
        onWithdraw={() => {}}
      />,
    );

  it("tells its sender that the other player has it open", () => {
    expect(list(true)).toContain("👀 Bob is looking at it");
    expect(list(true)).not.toContain("Bob to answer");
  });

  it("otherwise says who must answer", () => {
    expect(list(false)).toContain("Bob to answer");
  });
});

describe("the auction window", () => {
  function auction(): GameState {
    let state: GameState = game;
    for (let seed = 0; state.turn.stage.type !== "auction"; seed++) {
      // Roll until Ann lands on a tile she can decline.
      const rolled = applyAction({ ...game, rng: createGame({ players: game.players, seed: `a${seed}` }).rng }, "a", { type: "roll" });
      if (!rolled.ok || rolled.state.turn.stage.type !== "awaitingBuyDecision") continue;
      const declined = applyAction(rolled.state, "a", { type: "decline" });
      if (declined.ok) state = declined.state;
    }
    return state;
  }
  const state = auction();
  const window = (me: Viewer) => <AuctionDialog state={state} me={me} busy={false} countdownMs={10000} onBid={() => {}} />;

  it("on one screen bids for the next in line, who can pass the bid on", () => {
    const html = text(window(null));
    expect(html).toContain("Bob ’s bid");
    expect(buttons(window(null))).toContain("Pass ›");
  });

  it("online bids only as the screen's own player, with no Pass", () => {
    const html = text(window("c"));
    expect(html).toContain("Cal ’s bid");
    expect(buttons(window("c"))).not.toContain("Pass ›");
  });
});

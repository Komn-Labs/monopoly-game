import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { availableActions, createGame, isTurnActionType, tileNamed, type GameState } from "@game/shared";
import { ActionBar } from "./ActionBar.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "bar",
});

/** Ann owes $30 on her turn and owns a tile to raise it from. */
function owing(to: string): GameState {
  const state: GameState = JSON.parse(JSON.stringify(game));
  state.players[0]!.cash = 0;
  state.debts = [{ from: "a", to, amount: 30, reason: "card" }];
  state.properties[tileNamed("Mudbrook")]!.owner = "a";
  return state;
}

const buttons = (state: GameState) => {
  const html = renderToStaticMarkup(
    <ActionBar
      state={state}
      available={availableActions(state, "a").filter(isTurnActionType)}
      busy={false}
      rolling={false}
      readingCard={false}
      dialogOpen={false}
      color="#f00"
      onAct={() => {}}
      onBlocked={() => {}}
      nudge={0}
    />,
  );
  // Each button as [its words, whether it is faded, whether it can't be pressed at all].
  return [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attributes, content]) => [
    content!.replace(/<kbd.*<\/kbd>|<[^>]+>/g, ""),
    attributes!.includes('aria-disabled="true"'),
    / disabled=/.test(attributes!),
  ]);
};

describe("ActionBar for a player who owes", () => {
  it("shows Roll dice faded but pressable", () => {
    expect(buttons(owing("bank"))[0]).toEqual(["Roll dice", true, false]);
  });

  it("offers bankruptcy at once when the bank is owed", () => {
    expect(buttons(owing("bank"))[1]).toEqual(["Declare bankruptcy", false, false]);
  });

  it("fades bankruptcy while a player is owed and there is something to sell", () => {
    expect(buttons(owing("b"))[1]).toEqual(["Declare bankruptcy", true, false]);
  });

  it("fades nothing for a player who owes nothing", () => {
    expect(buttons(game)).toEqual([
      ["Roll dice", false, false],
      ["Declare bankruptcy", false, false],
    ]);
  });
});

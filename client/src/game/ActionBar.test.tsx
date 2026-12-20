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

const buttons = (state: GameState, offline = false) => {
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
      offline={offline}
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

  it("fades nothing for a player who owes nothing", () => {
    expect(buttons(game)).toEqual([["Roll dice", false, false]]);
  });

  it("can't be pressed while the connection is lost", () => {
    expect(buttons(game, true)).toEqual([["Roll dice", false, true]]);
    expect(buttons(owing("bank"), true)[0]).toEqual(["Roll dice", true, true]);
  });
});

/**
 * Long random games through the game checker (`testing/gameCheck.ts`, also
 * run by `npm run check:games`): after every action, money is accounted for,
 * the state keeps its rules, events match what changed, and nobody is stuck.
 */
import { describe, expect, it } from "vitest";
import { groupTiles, turnLimit } from "./index.js";
import {
  checkState,
  checkStep,
  fullGamePlans,
  missingFeatures,
  playGame,
  replayGame,
  standardPlans,
  startGame,
} from "./testing/gameCheck.js";

const plans = standardPlans("vitest", 300);

describe("random games", () => {
  const runs = plans.map((plan) => playGame(plan));

  it.each(runs.map((run) => [run.plan.name, run] as const))("%s: every action passes the checks", (_name, run) => {
    expect(run.problems).toEqual([]);
    // Each game runs its turns, or ends sooner with a winner.
    expect(run.state.turn.number > run.plan.turns || run.state.status === "finished").toBe(true);
  });

  it("show every feature the engine has", () => {
    expect(missingFeatures(runs)).toEqual([]);
  });

  it("are exactly repeatable from the seed", () => {
    const run = runs[0]!;
    expect(replayGame(run.plan, run.steps)).toEqual(run.state);
    expect(playGame(run.plan)).toEqual(run);
  });
});

describe("full games", () => {
  // A few of the games `npm run check:full` plays: 2, 3 and 4 players, one of each rule set.
  const runs = fullGamePlans("vitest", 3).map((plan) => playGame(plan));

  it.each(runs.map((run) => [run.plan.name, run] as const))("%s: ends with a winner", (_name, run) => {
    expect(run.problems).toEqual([]);
    expect(run.state.status).toBe("finished");
    // The last player left wins, or at the turn limit the richest (the checker checks which).
    const left = run.state.players.filter((p) => !p.bankrupt).map((p) => p.id);
    if (left.length > 1) expect(run.state.turn.number).toBe(turnLimit(run.state));
    expect(left).toContain(run.state.winnerId);
  });

  it("lose players only when they run out of money", () => {
    for (const run of runs) expect(run.seen.get("wentBankrupt:withoutDebt")).toBeUndefined();
  });

  it("cover every player count and rule set", () => {
    const plans = fullGamePlans("vitest", 15);
    expect(new Set(plans.map((p) => `${p.players} ${JSON.stringify(p.settings)}`)).size).toBe(15);
  });
});

describe("the checker", () => {
  const plan = plans.find((p) => p.sets)!;
  const brown = groupTiles("brown");

  it("accepts a fresh game", () => {
    expect(checkState(startGame(plan))).toEqual([]);
  });

  it("reports a full game that has no winner", () => {
    const run = playGame(fullGamePlans("vitest", 1, 3)[0]!);
    expect(run.problems.map((p) => p.message)).toEqual(["No winner after 3 turns"]);
  });

  it("finds buildings that break the rules", () => {
    const state = startGame(plan);
    state.properties[brown[0]!]!.buildings = 2;
    expect(checkState(state)).toEqual(["brown is built unevenly: 2,0"]);

    state.properties[brown[1]!]!.owner = null;
    state.properties[brown[1]!]!.buildings = 0;
    expect(checkState(state)).toContain("Mudbrook has buildings without its whole set");
  });

  it("finds money that changed without a payment", () => {
    const before = startGame(plan);
    const after = startGame(plan);
    after.players[0]!.cash -= 50;
    const step = { playerId: "p1", action: { type: "endTurn" } as const };
    expect(checkStep(before, step, after, [])).toContain("p1 has $1450 but the payments explain $1500");
  });
});

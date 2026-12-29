/** "Lap the block": the real game's rules in miniature, with the real amounts. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, JAIL_FINE, LAND_ON_START_BONUS, MAX_DOUBLES, PASS_START_BONUS, type DiceRoll } from "@game/shared";
import { GO_TO_JAIL, HOLIDAY, JAIL, LAP_TILES, START, describeLapTurn, lapRoll, newLap, type LapState } from "./lapGame.js";

const at = (position: number, more: Partial<LapState> = {}): LapState => ({ ...newLap(), position, ...more });

describe("lap the block", () => {
  it("starts on Start with the real starting cash", () => {
    expect(newLap()).toMatchObject({ position: START, banked: DEFAULT_SETTINGS.startingCash, laps: 0, inJail: false });
  });

  it("hops tile by tile, and pays the Start bonus for going past Start", () => {
    const turn = lapRoll(at(10), [2, 3]);
    expect(turn.path).toEqual([11, 0, 1, 2, 3].map((t) => t % LAP_TILES));
    expect(turn.state.position).toBe(3);
    expect(turn.state.laps).toBe(1);
    expect(turn.state.banked).toBe(DEFAULT_SETTINGS.startingCash + PASS_START_BONUS);
    expect(turn.notes).toContainEqual({ kind: "passedStart", amount: PASS_START_BONUS });
  });

  it("pays more for landing right on Start", () => {
    const turn = lapRoll(at(7), [1, 4]);
    expect(turn.state.position).toBe(START);
    expect(turn.state.banked).toBe(DEFAULT_SETTINGS.startingCash + LAND_ON_START_BONUS);
    expect(turn.notes).toContainEqual({ kind: "landedOnStart", amount: LAND_ON_START_BONUS });
  });

  it("pays nothing without coming round", () => {
    const turn = lapRoll(at(START), [2, 3]);
    expect(turn.state).toMatchObject({ position: 5, banked: DEFAULT_SETTINGS.startingCash, laps: 0 });
  });

  it("counts doubles in a row, and sends three in a row to Jail without moving", () => {
    let state = at(1);
    for (let i = 1; i < MAX_DOUBLES; i++) {
      const turn = lapRoll(state, [1, 1]);
      expect(turn.notes).toContainEqual({ kind: "doubles" });
      state = turn.state;
      expect(state.doublesInRow).toBe(i);
    }
    const third = lapRoll(state, [2, 2]);
    expect(third.path).toEqual([]);
    expect(third.sentTo).toBe(JAIL);
    expect(third.state).toMatchObject({ position: JAIL, inJail: true, doublesInRow: 0 });
    // A roll that isn't doubles starts the count again.
    expect(lapRoll(at(1, { doublesInRow: 2 }), [1, 2]).state.doublesInRow).toBe(0);
  });

  it("sends the Go to Jail corner to Jail", () => {
    const turn = lapRoll(at(GO_TO_JAIL - 3), [1, 2]);
    expect(turn.path.at(-1)).toBe(GO_TO_JAIL);
    expect(turn.state).toMatchObject({ position: JAIL, inJail: true });
    expect(turn.notes).toContainEqual({ kind: "goToJail" });
  });

  it("leaves Jail for free on doubles, or for the real fine", () => {
    const free = lapRoll(at(JAIL, { inJail: true }), [2, 2]);
    expect(free.state).toMatchObject({ inJail: false, banked: DEFAULT_SETTINGS.startingCash, position: JAIL + 4 });
    expect(free.notes).toContainEqual({ kind: "rolledOut" });
    const paid = lapRoll(at(JAIL, { inJail: true }), [1, 2]);
    expect(paid.state).toMatchObject({ inJail: false, banked: DEFAULT_SETTINGS.startingCash - JAIL_FINE, position: JAIL + 3 });
  });

  it("notes a Holiday, and says what happened in words", () => {
    const holiday = lapRoll(at(HOLIDAY - 3), [1, 2]);
    expect(holiday.notes).toContainEqual({ kind: "holiday" });
    const dice: DiceRoll = [3, 3];
    expect(describeLapTurn(dice, lapRoll(at(10), dice), "city")).toBe("3 and 3. Doubles: roll again! Past Start: +$200!");
    expect(describeLapTurn(dice, lapRoll(at(10), dice), "kingdom")).toContain("Past Start: +£200!");
  });

  it("never changes the state it is given", () => {
    const before = Object.freeze(at(10));
    lapRoll(before, [6, 6]);
    expect(before.position).toBe(10);
  });
});

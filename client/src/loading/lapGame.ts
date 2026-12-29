/**
 * "Lap the block": a game to play while a page loads. A token goes round a
 * small board of 12 tiles, by the roll of the dice, and banks money each time
 * it comes past Start. Its rules are the real game's in miniature, with the
 * real amounts, so it teaches them: the Start bonus (more for landing right on
 * it), doubles rolling again, three doubles in a row or the Go to Jail corner
 * sending you to Jail, and the fine for walking out.
 *
 * Only for fun: it never touches a game, and its dice are the screen's own.
 */
import { DEFAULT_SETTINGS, JAIL_FINE, LAND_ON_START_BONUS, MAX_DOUBLES, moneyIn, PASS_START_BONUS, type DiceRoll, type ThemeId, WORDS } from "@game/shared";

/** The tiles round the block, from Start, clockwise. Corners at 0, 3, 6 and 9. */
export const LAP_TILES = 12;
export const START = 0;
export const JAIL = 3;
export const HOLIDAY = 6;
export const GO_TO_JAIL = 9;

export interface LapState {
  position: number;
  banked: number;
  laps: number;
  rolls: number;
  doublesInRow: number;
  inJail: boolean;
}

export type LapNote =
  | { kind: "passedStart"; amount: number }
  | { kind: "landedOnStart"; amount: number }
  | { kind: "doubles" }
  | { kind: "threeDoubles" }
  | { kind: "goToJail" }
  | { kind: "rolledOut" }
  | { kind: "paidFine"; amount: number }
  | { kind: "holiday" };

export interface LapTurn {
  state: LapState;
  /** The tiles the token hops onto, in order (empty if it doesn't walk). */
  path: number[];
  /** Where it ends, if it is moved there without walking (to Jail). */
  sentTo: number | null;
  notes: LapNote[];
}

export const newLap = (): LapState => ({
  position: START,
  banked: DEFAULT_SETTINGS.startingCash,
  laps: 0,
  rolls: 0,
  doublesInRow: 0,
  inJail: false,
});

/** One roll of the dice: where the token goes, and what that is worth. */
export function lapRoll(before: LapState, dice: DiceRoll): LapTurn {
  const doubles = dice[0] === dice[1];
  const total = dice[0] + dice[1];
  const state: LapState = { ...before, rolls: before.rolls + 1 };
  const notes: LapNote[] = [];

  if (state.inJail) {
    // Doubles roll you out for free; otherwise you pay the fine and go.
    state.inJail = false;
    if (doubles) notes.push({ kind: "rolledOut" });
    else {
      state.banked -= JAIL_FINE;
      notes.push({ kind: "paidFine", amount: JAIL_FINE });
    }
    state.doublesInRow = 0;
  } else if (doubles) {
    state.doublesInRow += 1;
    if (state.doublesInRow >= MAX_DOUBLES) {
      notes.push({ kind: "threeDoubles" });
      return { state: { ...state, position: JAIL, inJail: true, doublesInRow: 0 }, path: [], sentTo: JAIL, notes };
    }
    notes.push({ kind: "doubles" });
  } else {
    state.doublesInRow = 0;
  }

  const path: number[] = [];
  for (let step = 1; step <= total; step++) path.push((state.position + step) % LAP_TILES);
  const to = path[path.length - 1]!;
  const wentRound = state.position + total >= LAP_TILES;
  state.position = to;
  if (wentRound) {
    state.laps += 1;
    const amount = to === START ? LAND_ON_START_BONUS : PASS_START_BONUS;
    state.banked += amount;
    notes.push({ kind: to === START ? "landedOnStart" : "passedStart", amount });
  }
  if (to === HOLIDAY) notes.push({ kind: "holiday" });
  if (to === GO_TO_JAIL) {
    notes.push({ kind: "goToJail" });
    return { state: { ...state, position: JAIL, inJail: true, doublesInRow: 0 }, path, sentTo: JAIL, notes };
  }
  return { state, path, sentTo: null, notes };
}

/** What a roll did, in a few words, for the screen and for screen readers. The money is written as in the theme the page is in. */
export function describeLapTurn(dice: DiceRoll, turn: LapTurn, theme: ThemeId): string {
  const money = (amount: number) => moneyIn(WORDS[theme], amount);
  const parts = [`${dice[0]} and ${dice[1]}.`];
  for (const note of turn.notes) {
    switch (note.kind) {
      case "passedStart":
        parts.push(`Past Start: +${money(note.amount)}!`);
        break;
      case "landedOnStart":
        parts.push(`Right on Start: +${money(note.amount)}!`);
        break;
      case "doubles":
        parts.push("Doubles: roll again!");
        break;
      case "threeDoubles":
        parts.push(`${MAX_DOUBLES} doubles in a row: off to Jail!`);
        break;
      case "goToJail":
        parts.push("Go to Jail!");
        break;
      case "rolledOut":
        parts.push("Doubles: out of Jail for free.");
        break;
      case "paidFine":
        parts.push(`Paid ${money(note.amount)} to leave Jail.`);
        break;
      case "holiday":
        parts.push("Holiday: put your feet up.");
        break;
    }
  }
  return parts.join(" ");
}

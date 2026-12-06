/**
 * Phase 1 "done when" check: play long random games and verify, after every
 * action, that money is fully accounted for and the state stays valid.
 */
import { describe, expect, it } from "vitest";
import {
  BOARD,
  BOARD_SIZE,
  CARDS,
  CARD_DECKS,
  HOTEL,
  JAIL_CARD_ID,
  JAIL_INDEX,
  applyAction,
  groupTiles,
  isOwnable,
  nextRandom,
  seedRng,
  type GameEvent,
  type ColorGroup,
  type GameSettings,
  type GameState,
} from "./index.js";
import { giveSet, newGame, randomAction } from "./testUtils.js";

/** Cash of every player and the pot must change by exactly the payments recorded. */
function checkMoney(before: GameState, after: GameState, events: GameEvent[]): void {
  const expected = new Map(before.players.map((p) => [p.id, p.cash]));
  let pot = before.holidayPot;
  for (const event of events) {
    if (event.type !== "payment") continue;
    expect(event.amount, "payments are positive").toBeGreaterThan(0);
    for (const [account, delta] of [
      [event.from, -event.amount],
      [event.to, event.amount],
    ] as const) {
      if (account === "pot") pot += delta;
      else if (account !== "bank") expected.set(account, expected.get(account)! + delta);
    }
  }
  for (const player of after.players) {
    if (player.cash !== expected.get(player.id)) {
      throw new Error(`${player.id} has $${player.cash}, payments explain $${expected.get(player.id)}`);
    }
  }
  if (after.holidayPot !== pot) throw new Error(`Pot is $${after.holidayPot}, payments explain $${pot}`);
  if (pot < 0) throw new Error("Pot went below $0");
}

/** Facts that must hold in every state. */
function checkState(state: GameState): void {
  const ids = new Set(state.players.map((p) => p.id));
  for (const p of state.players) {
    if (!Number.isInteger(p.position) || p.position < 0 || p.position >= BOARD_SIZE) throw new Error("Bad position");
    if (p.inJail && p.position !== JAIL_INDEX) throw new Error("Jailed player not on the Jail tile");
    if (p.jailTurns < 0 || p.jailTurns > 2 || (!p.inJail && p.jailTurns !== 0)) throw new Error("Bad jail turns");
  }
  for (const deck of CARD_DECKS) {
    const held = state.players.flatMap((p) => p.jailCards).filter((d) => d === deck).length;
    const pile = state.decks[deck];
    if (new Set(pile).size !== pile.length) throw new Error(`Duplicate card in ${deck}`);
    if (pile.length + held !== CARDS[deck].length) throw new Error(`Cards missing from ${deck}`);
    if (held > 0 && pile.includes(JAIL_CARD_ID[deck])) throw new Error("Held jail card still in the deck");
  }
  for (const [index, property] of Object.entries(state.properties)) {
    if (property.owner !== null && !ids.has(property.owner)) throw new Error(`Tile ${index} owned by a stranger`);
    const tile = BOARD[Number(index)]!;
    if (!Number.isInteger(property.buildings) || property.buildings < 0 || property.buildings > HOTEL) {
      throw new Error(`Tile ${index} has ${property.buildings} buildings`);
    }
    if (property.buildings > 0) {
      // Buildings only on a whole colour set, all one owner's, none mortgaged, built evenly.
      if (tile.type !== "property") throw new Error(`Buildings on ${tile.name}, which isn't a colour property`);
      const set = groupTiles(tile.group).map((i) => state.properties[i]!);
      if (set.some((p) => p.owner !== property.owner)) throw new Error(`Buildings on ${tile.name} without its whole set`);
      if (set.some((p) => p.mortgaged)) throw new Error(`Buildings in ${tile.group} with a tile mortgaged`);
      const counts = set.map((p) => p.buildings);
      if (Math.max(...counts) - Math.min(...counts) > 1) throw new Error(`Uneven buildings in ${tile.group}: ${counts}`);
    }
  }
  const { stage } = state.turn;
  if (stage.type === "awaitingBuyDecision") {
    const tile = BOARD[stage.tileIndex]!;
    if (!isOwnable(tile) || state.properties[tile.index]!.owner !== null) throw new Error("Selling an owned tile");
  }
  if (state.players[state.currentPlayerIndex]?.bankrupt !== false) throw new Error("Bad current player");
}

/**
 * Play `turns` turns choosing random available actions; returns what happened.
 * `sets` gives player n the nth colour set at the start, so building happens often.
 */
function simulate(seed: string, turns: number, settings?: Partial<GameSettings>, sets: ColorGroup[] = []) {
  let state = newGame(4, settings, seed);
  sets.forEach((group, i) => giveSet(state, state.players[i]!.id, groupTiles(group)));
  const choices = { rng: seedRng(`${seed}/choices`) };
  const seen = new Set<string>();
  let actions = 0;

  while (state.turn.number <= turns) {
    const player = state.players[state.currentPlayerIndex]!;
    const action = randomAction(state, player.id, () => nextRandom(choices));
    if (!action) throw new Error(`${player.id} is stuck at ${state.turn.stage.type}`);

    const result = applyAction(state, player.id, action);
    if (!result.ok) throw new Error(`${JSON.stringify(action)} rejected: ${result.reason}`);
    checkMoney(state, result.state, result.events);
    checkState(result.state);

    for (const e of result.events) {
      seen.add(e.type);
      if (e.type === "payment") seen.add(`payment:${e.reason}`);
      if (e.type === "wentToJail") seen.add(`wentToJail:${e.reason}`);
      if (e.type === "leftJail") seen.add(`leftJail:${e.how}`);
      if (e.type === "drewCard") seen.add(`drewCard:${e.deck}`);
      if (e.type === "rentWaived") seen.add(`rentWaived:${e.reason}`);
      if (e.type === "built" && e.buildings === HOTEL) seen.add("built:hotel");
    }
    state = result.state;
    actions++;
  }
  return { state, seen, actions };
}

const EVERY_RULE = [
  "diceRolled",
  "moved",
  "bought",
  "declined",
  "turnStarted",
  "payment:passedStart",
  "payment:purchase",
  "payment:rent",
  "payment:tax",
  "payment:jailFine",
  "payment:card",
  "drewCard:chance",
  "drewCard:chest",
  "wentToJail:goToJailTile",
  "wentToJail:card",
  "wentToJail:threeDoubles",
  "stayedInJail",
  "leftJail:rolledDoubles",
  "leftJail:paidFine",
  "leftJail:usedCard",
  "leftJail:thirdFailedRoll",
];

describe("random 500-turn games", () => {
  it("keep money accounted for and the state valid (default settings)", () => {
    const { seen, actions } = simulate("sim-default", 500);

    expect(actions).toBeGreaterThan(1000);
    for (const rule of EVERY_RULE) expect(seen, `never saw ${rule}`).toContain(rule);
  });

  it("keep money accounted for and the state valid (house rules on)", () => {
    const { seen } = simulate("sim-house-rules", 500, {
      holidayPot: true,
      collectRentInJail: false,
      doubleRentOnFullSet: false,
    });

    expect(seen).toContain("payment:holidayPot");
    expect(seen).toContain("rentWaived:ownerInJail");
  });

  it("keep buildings even and on whole sets (each player starts with a colour set)", () => {
    const { seen, state } = simulate("sim-building", 300, undefined, ["brown", "orange", "red", "darkBlue"]);

    expect(seen).toContain("built");
    expect(seen).toContain("built:hotel");
    expect(seen).toContain("payment:building");
    expect(Object.values(state.properties).some((p) => p.buildings > 0)).toBe(true);
  });

  it("are exactly repeatable from the seed", () => {
    expect(simulate("sim-repeat", 200)).toEqual(simulate("sim-repeat", 200));
  });
});

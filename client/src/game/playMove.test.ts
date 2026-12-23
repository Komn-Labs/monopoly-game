/** A move takes exactly as long on every screen, whatever its browser or its player's settings. */
import { describe, expect, it } from "vitest";
import { BOARD, PLAYER_COLORS, THEMES, applyMove, createGame, tileNamed, type GameEvent, type GameState, type ThemeId } from "@game/shared";
import { CARD_MS, playMove, showRandom, type Message, type PlayedMove, type Stage } from "./playMove.js";
import { Timeline, type Clock } from "./timeline.js";

/** Ann is the dog, who walks in Model city; Bob the cat; Cas has no legs. */
const game = (themeId: ThemeId, cash = 1500): GameState =>
  createGame({
    players: ["ann", "bob", "cas"].map((id, i) => ({ id, name: id, color: PLAYER_COLORS[i]!.value })),
    settings: { themeId, startingCash: cash },
    seed: "together",
  });

/** The current player rolls from `position`, with the server's random number: as each browser works it out from the move. */
function roll(state: GameState, position: number, random: number, seat = 0): PlayedMove {
  const { id } = state.players[seat]!;
  const before: GameState = { ...state, currentPlayerIndex: seat, players: state.players.map((p) => (p.id === id ? { ...p, position } : p)) };
  const result = applyMove(before, { seq: 1, playerId: id, action: { type: "roll" }, random });
  if (!result.ok) throw new Error(result.reason);
  return { before, events: result.events, after: result.state };
}

/** A roll with an event like this, from a tile before `near`. */
function rollWith(state: GameState, near: number, wanted: (event: GameEvent) => boolean, seat = 0): PlayedMove {
  for (let random = 0; random < 2000; random++) {
    const move = roll(state, (near - 7 + BOARD.length) % BOARD.length, random, seat);
    if (move.events.some(wanted)) return move;
  }
  throw new Error("no such roll");
}

interface Screen {
  reducedMotion?: boolean;
  /** How much later than asked this browser's timers go off. */
  lateMs?: number;
  /** The numbers its dice show before. */
  showed?: [number, number];
}

/** Plays a move on a pretend screen and notes, with the time, what is seen on it. */
async function play(move: PlayedMove, { reducedMotion = false, lateMs = 0, showed = [1, 1] }: Screen = {}) {
  let now = 1000;
  const clock: Clock = { now: () => now, sleep: async (ms) => void (now += ms + lateMs) };
  const seen: { at: number; what: string; message?: Message }[] = [];
  const note = (what: string, message?: Message) => seen.push({ at: now - 1000, what, message });
  let dice = showed;
  const positions = new Set<number>();
  const stage: Stage = {
    shownDice: () => dice,
    dice: (value) => {
      dice = value as [number, number];
      note(`dice ${value.join("+")}`);
    },
    tumble: (tumble) => note(tumble ? "dice roll" : "dice lie still"),
    view: (state) => void positions.add(state.players[state.currentPlayerIndex]!.position),
    travel: (travel) => note(travel ? `walks to ${travel.position}` : "sits"),
    van: (van) => van && note("van"),
    message: (message) => note(message ? "opens" : "closes", message ?? undefined),
    event: (event) => note(event.type),
    sound: () => {},
    diceSound: () => {},
    vanSound: () => ({ drive: (moving) => note(moving ? "engine drives" : "engine idles"), skid: () => note("skid"), stop: () => note("van quiet") }),
    stopped: () => false,
    reducedMotion,
  };
  const time = new Timeline(1000, clock);
  const view = await playMove(move, stage, time);
  return { seen, view, ms: time.end - 1000, at: (what: string) => seen.filter((s) => s.what === what).map((s) => s.at), messages: seen.flatMap((s) => s.message ?? []), positions: positions.size };
}

const drew = (event: GameEvent) => event.type === "drewCard";
const jailed = (event: GameEvent) => event.type === "wentToJail" && event.reason === "goToJailTile";
const luxury = tileNamed("Luxury Tax");
const landsOnLuxury = (event: GameEvent) => event.type === "moved" && event.to === luxury;

describe.each(THEMES.map((t) => t.id))("one online move on every screen (%s)", (theme) => {
  const moves: [string, PlayedMove][] = [
    ["a drawn card, by a piece that walks", rollWith(game(theme), 7, drew)],
    ["a drawn card, by a piece that doesn't", rollWith(game(theme), 22, drew, 2)],
    ["the police van", rollWith(game(theme), 30, jailed)],
    ["a tax", rollWith(game(theme), luxury, landsOnLuxury)],
  ];

  it.each(moves)("%s: opens, closes and ends at the same time", async (_what, move) => {
    const one = await play(move);
    // Another browser works the same move out again; its dice lay otherwise; its player wants no motion; it is slow.
    const again = structuredClone(move);
    for (const screen of [{}, { showed: [6, 3] as [number, number] }, { reducedMotion: true }]) {
      const other = await play(again, screen);
      expect(other.at("opens")).toEqual(one.at("opens"));
      expect(other.at("closes")).toEqual(one.at("closes"));
      expect(other.at("dice lie still")).toEqual(one.at("dice lie still"));
      expect(other.ms).toBe(one.ms);
      expect(other.view).toEqual(one.view);
    }
    const slow = await play(again, { lateMs: 20 });
    slow.at("closes").forEach((at, i) => expect(at - one.at("closes")[i]!).toBeLessThanOrEqual(20));
    expect(slow.ms).toBe(one.ms);
  });

  it("a drawn card is read for CARD_MS before its effect", async () => {
    const { seen, at } = await play(moves[0]![1]);
    expect(at("closes")[0]! - at("opens")[0]!).toBeCloseTo(CARD_MS);
    const names = seen.map((s) => s.what);
    expect(names.indexOf("closes")).toBe(names.indexOf("opens") + 1);
    expect(names.indexOf("drewCard")).toBeLessThan(names.indexOf("opens"));
  });
});

describe("with reduced motion", () => {
  it("nothing moves: the piece goes straight to its tile, and the dice show the number only once the others' have stopped", async () => {
    for (const theme of THEMES.map((t) => t.id)) {
      const move = rollWith(game(theme), 12, (e) => e.type === "moved" && e.to === 12);
      const { seen, positions, at } = await play(move, { reducedMotion: true });
      // Where it was, and where it lands.
      expect(positions).toBe(2);
      expect(seen.some((s) => s.what.startsWith("walks"))).toBe(false);
      const number = seen.find((s) => /^dice \d/.test(s.what))!;
      expect(number.at).toBe(at("dice lie still")[0]);
      expect(number.at).toBeGreaterThanOrEqual(1000);
    }
    expect((await play(rollWith(game("city"), 30, jailed), { reducedMotion: true })).at("van")).toHaveLength(1);
  });
});

describe("the police van is heard", () => {
  it("screeches at each corner and as it stops for the player, not as it pulls away; idles while they get in; then is quiet", async () => {
    const { seen } = await play(rollWith(game("city"), 30, jailed));
    // The engine is told on every picture; only a change is heard.
    let engine = "";
    const heard = seen
      .map((s) => s.what)
      .filter((what) => {
        if (!what.startsWith("engine")) return /skid|van quiet/.test(what);
        const changed = what !== engine;
        engine = what;
        return changed;
      });
    expect(heard.filter((what) => what === "skid")).toHaveLength(3);
    expect(heard.filter((what) => what === "engine idles")).toHaveLength(1);
    expect(heard.at(-1)).toBe("van quiet");
    // Waiting, it doesn't screech; after it, it drives off.
    const idles = heard.indexOf("engine idles");
    expect(heard[idles + 1]).toBe("engine drives");
  });
});

describe("sent to jail by a card", () => {
  it("the van comes once the card has been read", async () => {
    const surprise = BOARD.findIndex((tile) => tile.name === "Surprise");
    const byCard = (event: GameEvent) => event.type === "wentToJail" && event.reason === "card";
    const { at } = await play(rollWith(game("city"), surprise, byCard));
    expect(at("van").length).toBeGreaterThan(0);
    expect(at("van")[0]).toBeGreaterThanOrEqual(at("closes")[0]!);
    expect(at("wentToJail")[0]).toBeGreaterThan(at("van").at(-1)!);
  });
});

describe("a flat tax", () => {
  it("is read, then paid", async () => {
    const { seen, messages } = await play(rollWith(game("city"), luxury, landsOnLuxury));
    expect(messages).toEqual([{ kind: "tax", playerId: "ann", tileIndex: luxury }]);
    const names = seen.map((s) => s.what);
    expect(names.indexOf("payment")).toBeGreaterThan(names.indexOf("closes"));
  });

  it("is one message for a player who can't pay it all, or anything", async () => {
    for (const cash of [40, 0]) {
      const poor = game("city");
      poor.players[0]!.cash = cash;
      expect((await play(rollWith(poor, luxury, landsOnLuxury))).messages).toHaveLength(1);
    }
  });

  it("says nothing more when what was owed for it is paid off, nor for Income Tax", async () => {
    const before = game("city");
    const pays = (event: Extract<GameEvent, { type: "payment" }>): PlayedMove => ({ before, events: [event], after: before });
    const payment = { type: "payment", from: "ann", to: "bank", amount: 10, reason: "tax" } as const;
    expect((await play(pays({ ...payment, tileIndex: luxury, debt: true }))).messages).toEqual([]);
    expect((await play(pays({ ...payment, tileIndex: tileNamed("Income Tax") }))).messages).toEqual([]);
  });
});

it("a move's look comes from the game after it, and is another one for another move", () => {
  const state = game("city");
  const numbers = (after: GameState) => Array.from({ length: 4 }, showRandom(after));
  const one = roll(state, 0, 1).after;
  expect(numbers(structuredClone(one))).toEqual(numbers(one));
  expect(numbers(roll(state, 0, 2).after)).not.toEqual(numbers(one));
});

it("leaves the player well over 10 seconds of the 30 before a vote to kick them can open", async () => {
  let longest = 0;
  for (const theme of THEMES.map((t) => t.id)) {
    const state = game(theme);
    for (const card of [7, 22, 30, 36]) {
      for (let random = 0; random < 250; random++) longest = Math.max(longest, (await play(roll(state, card - 7, random), { reducedMotion: true })).ms);
    }
  }
  console.info(`longest move: ${longest} ms`);
  expect(longest).toBeGreaterThan(2 * CARD_MS - 5000);
  expect(longest).toBeLessThan(18_000);
});

import { describe, expect, it } from "vitest";
import { createGame } from "@game/shared";
import { addToLog, logEntry, parseLog, startingLog, type LogEntry } from "./log.js";

const game = createGame({
  players: [
    { id: "r", name: "Red", color: "#f00" },
    { id: "b", name: "Blue", color: "#00f" },
  ],
  seed: "log",
});

describe("logEntry", () => {
  it("describes the event in the colour of the player it is about", () => {
    expect(logEntry({ type: "payment", from: "r", to: "b", amount: 14, reason: "rent", tileIndex: 5 }, game, 7)).toEqual({
      id: 7,
      text: "Red paid $14 rent to Blue for North Station",
      color: "#f00",
    });
  });

  it("marks the start of a turn with its number", () => {
    expect(logEntry({ type: "turnStarted", playerId: "b", turnNumber: 4 }, game, 1)).toMatchObject({
      text: "Blue's turn",
      color: "#00f",
      turn: 4,
    });
  });

  it("skips events another entry tells", () => {
    expect(logEntry({ type: "payment", from: "r", to: "bank", amount: 60, reason: "purchase" }, game, 1)).toBeNull();
  });
});

describe("addToLog", () => {
  const entry = (id: number): LogEntry => ({ id, text: `entry ${id}`, color: "#000" });

  it("puts the newest entry first", () => {
    expect(addToLog([entry(1)], entry(2)).map((e) => e.id)).toEqual([2, 1]);
  });

  it("keeps the whole game, also after saving and loading", () => {
    let log: LogEntry[] = [];
    for (let id = 1; id <= 1000; id++) log = addToLog(log, entry(id));
    const loaded = parseLog(JSON.parse(JSON.stringify(log)));
    expect(loaded).toHaveLength(1000);
    expect(loaded.at(-1)!.id).toBe(1);
  });
});

describe("startingLog", () => {
  it("opens with the first player's turn", () => {
    expect(startingLog(game)).toEqual([{ id: 1, text: "Red's turn", color: "#f00", turn: 1 }]);
  });
});

describe("parseLog", () => {
  it("accepts a saved log", () => {
    const log = [{ id: 2, text: "Blue's turn", color: "#00f", turn: 2 }, { id: 1, text: "Red rolled 3 + 4", color: "#f00" }];
    expect(parseLog(JSON.parse(JSON.stringify(log)))).toEqual(log);
  });

  it("gives an empty log for anything unreadable", () => {
    expect(parseLog(null)).toEqual([]);
    expect(parseLog("nope")).toEqual([]);
    expect(parseLog([{ id: "1", text: "x", color: "#000" }])).toEqual([]);
    expect(parseLog([{ id: 1, text: "x", color: "#000", turn: "2" }])).toEqual([]);
  });
});

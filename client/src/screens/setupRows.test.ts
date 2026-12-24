import { describe, expect, it } from "vitest";
import { MAX_PLAYERS, PLAYER_COLORS, createGame } from "@game/shared";
import { BOTS_AT_FIRST, rowsWithBots, addBotRow, addRow, canBeBot, initialRows, removeRow, setRowKind, toNewPlayers, updateRow } from "./setupRows.js";

describe("setup rows", () => {
  it("start with two players in different colours", () => {
    const rows = initialRows();
    expect(rows.map((r) => r.name)).toEqual(["Player 1", "Player 2"]);
    expect(rows[0]?.color).not.toBe(rows[1]?.color);
  });

  it("start with the last game's players when given", () => {
    const rows = initialRows([
      { name: "Ann", color: "#14b8a6" },
      { name: "Bob", color: "#ef4444" },
      { name: "Cy", color: "#3b82f6" },
    ]);
    expect(rows.map((r) => [r.name, r.color])).toEqual([
      ["Ann", "#14b8a6"],
      ["Bob", "#ef4444"],
      ["Cy", "#3b82f6"],
    ]);
  });

  it("give a new row the first free colour and a name nobody has", () => {
    let rows = initialRows();
    rows = updateRow(rows, rows[0]!.key, { color: PLAYER_COLORS[2]!.value, name: "Player 3" });
    rows = addRow(rows);
    expect(rows[2]?.color).toBe(PLAYER_COLORS[0]!.value);
    expect(rows[2]?.name).toBe("Player 4");
  });

  it("keep keys unique after removing and adding", () => {
    let rows = addRow(initialRows());
    rows = removeRow(rows, rows[1]!.key);
    rows = addRow(rows);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it("give every possible player a different colour", () => {
    let rows = initialRows();
    while (rows.length < MAX_PLAYERS) rows = addRow(rows);
    expect(new Set(rows.map((r) => r.color)).size).toBe(MAX_PLAYERS);
  });

  it("make players the engine accepts, in row order", () => {
    let rows = initialRows();
    while (rows.length < MAX_PLAYERS) rows = addRow(rows);
    const players = toNewPlayers(rows);
    expect(players.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
    const game = createGame({ players });
    expect(game.players.map((p) => p.name)).toEqual(rows.map((r) => r.name));
  });
});

describe("setup rows with bots", () => {
  const seq = (...values: number[]) => {
    let i = 0;
    return () => values[i++ % values.length]!;
  };

  it("add a bot with a name nobody has, and carry the flag to createGame", () => {
    const rows = addBotRow(initialRows(), seq(0.3));
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ bot: true });
    expect(["Player 1", "Player 2"]).not.toContain(rows[2]!.name);
    const players = toNewPlayers(rows);
    expect(players.map((p) => p.bot)).toEqual([undefined, undefined, true]);
    expect(createGame({ players, seed: "bots" }).players.map((p) => p.bot)).toEqual([undefined, undefined, true]);
  });

  it("turn a row into a bot and back, but never the last person", () => {
    let rows = initialRows();
    const [a, b] = rows;
    rows = setRowKind(rows, b!.key, true, seq(0.5));
    expect(rows[1]).toMatchObject({ bot: true });
    expect(canBeBot(rows, a!.key)).toBe(false);
    // The only person stays a person.
    expect(setRowKind(rows, a!.key, true, seq(0.5))[0]!.bot).toBe(false);
    rows = setRowKind(rows, b!.key, false, seq(0.5));
    expect(rows[1]).toMatchObject({ bot: false, name: "Player 2" });
  });

  it("never give a bot a name already in the room, any case", () => {
    let rows = initialRows([{ name: "ALICE", color: "#14b8a6" }, { name: "liam", color: "#ef4444" }]);
    for (let i = 0; i < 200; i++) {
      const bot = setRowKind(rows, rows[1]!.key, true, seq(i / 200))[1]!;
      expect(bot.name.toLowerCase()).not.toBe("alice");
    }
    rows = addBotRow(rows, seq(0.1));
    expect(new Set(rows.map((r) => r.name.toLowerCase())).size).toBe(3);
  });

  it("start with the last game's bots", () => {
    const rows = initialRows([{ name: "Ann", color: "#14b8a6" }, { name: "Nimal", color: "#ef4444", bot: true }]);
    expect(rows.map((r) => r.bot)).toEqual([false, true]);
  });
});

describe("rowsWithBots", () => {
  it("is one person and then bots, with names and colours of their own", () => {
    const rows = rowsWithBots(() => 0.5);
    expect(rows.map((r) => r.bot)).toEqual([false, ...Array.from({ length: BOTS_AT_FIRST }, () => true)]);
    expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.color)).size).toBe(rows.length);
  });
});

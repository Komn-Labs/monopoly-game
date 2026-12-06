import { describe, expect, it } from "vitest";
import { MAX_PLAYERS, createGame } from "@game/shared";
import { PLAYER_COLORS, addRow, initialRows, removeRow, toNewPlayers, updateRow } from "./setupRows.js";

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

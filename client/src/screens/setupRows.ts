/**
 * The player rows on the new game screen, as pure functions so they can be
 * tested. These only help fill in the form; `createGame` still checks the
 * players and its error is shown as it is.
 */
import type { NewPlayer } from "@game/shared";

export interface PlayerColor {
  name: string;
  value: string;
}

/** Colours players can pick: distinct from each other and from the board's group colours. */
export const PLAYER_COLORS: readonly PlayerColor[] = [
  { name: "Red", value: "#ef4444" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Green", value: "#22c55e" },
  { name: "Orange", value: "#f97316" },
  { name: "Purple", value: "#a855f7" },
  { name: "Pink", value: "#ec4899" },
  { name: "Teal", value: "#14b8a6" },
  { name: "Black", value: "#1f2937" },
];

export interface SetupRow {
  /** Stable key for React; not the player id. */
  key: number;
  name: string;
  color: string;
}

/** A new row with the first colour nobody has and a "Player n" name nobody has. */
export function addRow(rows: readonly SetupRow[]): SetupRow[] {
  const taken = new Set(rows.map((r) => r.color));
  const color = PLAYER_COLORS.find((c) => !taken.has(c.value))?.value ?? PLAYER_COLORS[0]!.value;
  const names = new Set(rows.map((r) => r.name.trim().toLowerCase()));
  let n = rows.length + 1;
  while (names.has(`player ${n}`)) n++;
  const key = Math.max(0, ...rows.map((r) => r.key)) + 1;
  return [...rows, { key, name: `Player ${n}`, color }];
}

export function removeRow(rows: readonly SetupRow[], key: number): SetupRow[] {
  return rows.filter((r) => r.key !== key);
}

export function updateRow(rows: readonly SetupRow[], key: number, change: Partial<Omit<SetupRow, "key">>): SetupRow[] {
  return rows.map((r) => (r.key === key ? { ...r, ...change } : r));
}

/** The form's starting rows: the players of the last game, or two new ones. */
export function initialRows(players?: readonly Pick<NewPlayer, "name" | "color">[]): SetupRow[] {
  if (players && players.length > 0) {
    return players.map((p, i) => ({ key: i + 1, name: p.name, color: p.color }));
  }
  return addRow(addRow([]));
}

/** The players to pass to `createGame`, in turn order (top row first). */
export function toNewPlayers(rows: readonly SetupRow[]): NewPlayer[] {
  return rows.map((r, i) => ({ id: `p${i + 1}`, name: r.name, color: r.color }));
}

/**
 * The player rows on the new game screen, as pure functions so they can be
 * tested. These only help fill in the form; `createGame` still checks the
 * players and its error is shown as it is.
 */
import { PLAYER_COLORS, pickBotName, type NewPlayer } from "@game/shared";

export interface SetupRow {
  /** Stable key for React; not the player id. */
  key: number;
  name: string;
  color: string;
  /** A computer player (its name is picked at random; its style and skill when the game starts). */
  bot: boolean;
}

/** A new row with the first colour nobody has and a "Player n" name nobody has. */
export function addRow(rows: readonly SetupRow[]): SetupRow[] {
  const taken = new Set(rows.map((r) => r.color));
  const color = PLAYER_COLORS.find((c) => !taken.has(c.value))?.value ?? PLAYER_COLORS[0]!.value;
  const names = new Set(rows.map((r) => r.name.trim().toLowerCase()));
  let n = rows.length + 1;
  while (names.has(`player ${n}`)) n++;
  const key = Math.max(0, ...rows.map((r) => r.key)) + 1;
  return [...rows, { key, name: `Player ${n}`, color, bot: false }];
}

/** A new row that is a bot, with a random name nobody has. */
export function addBotRow(rows: readonly SetupRow[], random: () => number): SetupRow[] {
  const added = addRow(rows);
  const row = added.at(-1)!;
  return updateRow(added, row.key, { bot: true, name: pickBotName(rows.map((r) => r.name), random) });
}

/**
 * Turn a row into a bot (with a random name nobody has) or back into a person
 * (named "Player n"). The last person can't become a bot: a game needs one.
 */
export function setRowKind(rows: readonly SetupRow[], key: number, bot: boolean, random: () => number): SetupRow[] {
  const row = rows.find((r) => r.key === key);
  if (!row || row.bot === bot) return [...rows];
  if (bot && !canBeBot(rows, key)) return [...rows];
  const others = rows.filter((r) => r.key !== key).map((r) => r.name);
  if (bot) return updateRow(rows, key, { bot: true, name: pickBotName(others, random) });
  const taken = new Set(others.map((n) => n.trim().toLowerCase()));
  let n = rows.findIndex((r) => r.key === key) + 1;
  while (taken.has(`player ${n}`)) n++;
  return updateRow(rows, key, { bot: false, name: `Player ${n}` });
}

/** Whether this row may become a bot: another row is a person. */
export function canBeBot(rows: readonly SetupRow[], key: number): boolean {
  return rows.some((r) => r.key !== key && !r.bot);
}

export function removeRow(rows: readonly SetupRow[], key: number): SetupRow[] {
  return rows.filter((r) => r.key !== key);
}

export function updateRow(rows: readonly SetupRow[], key: number, change: Partial<Omit<SetupRow, "key">>): SetupRow[] {
  return rows.map((r) => (r.key === key ? { ...r, ...change } : r));
}

/** How many bots the app's "Play with bots" starts with. */
export const BOTS_AT_FIRST = 3;

/** One person against bots, to fill in the form for a game alone. */
export function rowsWithBots(random: () => number): SetupRow[] {
  let rows = addRow([]);
  for (let i = 0; i < BOTS_AT_FIRST; i++) rows = addBotRow(rows, random);
  return rows;
}

/** The form's starting rows: the players of the last game, or two new ones. */
export function initialRows(players?: readonly Pick<NewPlayer, "name" | "color" | "bot">[]): SetupRow[] {
  if (players && players.length > 0) {
    return players.map((p, i) => ({ key: i + 1, name: p.name, color: p.color, bot: p.bot === true }));
  }
  return addRow(addRow([]));
}

/** The players to pass to `createGame`, in turn order (top row first). */
export function toNewPlayers(rows: readonly SetupRow[]): NewPlayer[] {
  return rows.map((r, i) => ({ id: `p${i + 1}`, name: r.name, color: r.color, ...(r.bot ? { bot: true as const } : {}) }));
}

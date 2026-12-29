/** What Games and Fair play can be narrowed to, as the server is asked for it (server/src/stats/gamesHistory.ts). */
export interface Narrowed {
  room: "" | "public" | "private";
  table: "" | "2" | "3" | "4" | "5";
  bots: "" | "without" | "with";
}

export const ALL_GAMES: Narrowed = { room: "", table: "", bots: "" };

export const CHOICES: { [What in keyof Narrowed]: { name: string; choices: Array<readonly [Narrowed[What], string]> } } = {
  room: { name: "Rooms", choices: [["", "All rooms"], ["public", "Public"], ["private", "Private"]] },
  table: { name: "At the table", choices: [["", "Any number"], ["2", "2 players"], ["3", "3 players"], ["4", "4 players"], ["5", "5 or more"]] },
  bots: { name: "Bots", choices: [["", "With or without"], ["without", "Only people"], ["with", "With bots"]] },
};

export const isNarrowed = ({ room, table, bots }: Narrowed): boolean => room !== "" || table !== "" || bots !== "";

/** This browser's time beside UTC, in minutes, for the hours games start. */
export const offsetHere = (): number => -new Date().getTimezoneOffset();

/** The rest of the address: "&offset=330&room=public". */
export const askedFor = (narrowed: Narrowed, offset: number): string =>
  `&offset=${offset}${Object.entries(narrowed).filter(([, value]) => value !== "").map(([what, value]) => `&${what}=${value}`).join("")}`;

/** "GMT+5:30" */
export function zoneName(offset: number): string {
  const minutes = Math.abs(offset) % 60;
  return `GMT${offset < 0 ? "−" : "+"}${Math.floor(Math.abs(offset) / 60)}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
}

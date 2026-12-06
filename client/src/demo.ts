import type { Player } from "@game/shared";

/** Fake players so the board can be designed before the server runs the game. */
export const DEMO_PLAYERS: Player[] = [
  { id: "p1", name: "Red", color: "#ef4444", cash: 1500, position: 0, inJail: false, bankrupt: false },
  { id: "p2", name: "Blue", color: "#3b82f6", cash: 1500, position: 0, inJail: false, bankrupt: false },
  { id: "p3", name: "Green", color: "#22c55e", cash: 1500, position: 0, inJail: false, bankrupt: false },
  { id: "p4", name: "Purple", color: "#a855f7", cash: 1500, position: 0, inJail: false, bankrupt: false },
];

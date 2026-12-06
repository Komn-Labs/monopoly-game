import { createGame, type Player } from "@game/shared";

/** Demo players, made by the real engine, so the board can be designed before the rules are wired in. */
export const DEMO_PLAYERS: Player[] = createGame({
  players: [
    { id: "p1", name: "Red", color: "#ef4444" },
    { id: "p2", name: "Blue", color: "#3b82f6" },
    { id: "p3", name: "Green", color: "#22c55e" },
    { id: "p4", name: "Purple", color: "#a855f7" },
  ],
}).players;

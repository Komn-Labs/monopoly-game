/**
 * Online, a player whose connection is lost shows it on their card (SPEC.md
 * Part 2, C2): an icon with a label, the seconds left on their turn, and
 * "+1 minute" for the other players while it is offered.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createGame } from "@game/shared";
import type { Connections } from "../game/gamePlaying.js";
import { PlayerPanel } from "./PlayerPanel.js";

const game = createGame({
  players: [
    { id: "a", name: "Ann", color: "#f00" },
    { id: "b", name: "Bob", color: "#00f" },
  ],
  seed: "away",
});

const html = (connections?: Connections, me: string | null = "b") =>
  renderToStaticMarkup(<PlayerPanel view={game} connections={connections} me={me} />);

const connections = (clock: Connections["clock"], away = ["a"]): Connections => ({ away, clock, extend: () => {} });

describe("a lost connection on a player card", () => {
  it("shows nothing when everyone is connected, or on one screen", () => {
    expect(html(connections(null, []))).not.toContain("lost the connection");
    expect(html(undefined, null)).not.toContain("lost the connection");
  });

  it("shows the icon with a label, and the card dimmed", () => {
    const page = html(connections(null));
    expect(page).toContain('aria-label="Ann has lost the connection"');
    expect(page).toContain('title="Ann has lost the connection"');
    expect(page).toContain("player--away");
    // Off their turn nothing is counting down yet.
    expect(page).toContain("Connection lost");
  });

  it("on their turn, counts down to the removal, with +1 minute for the others while it is offered", () => {
    const clock = { playerId: "a", removeAt: Date.now() + 27_500, reason: "disconnected" as const, canExtend: true };
    const page = html(connections(clock));
    expect(page).toContain("Removed in 28 s unless back");
    expect(page).toContain("+1 minute");
    // Not for the player themselves (their own screen, back in a moment), nor once it is given.
    expect(html(connections(clock), "a")).not.toContain("+1 minute");
    expect(html(connections({ ...clock, canExtend: false }))).not.toContain("+1 minute");
  });
});

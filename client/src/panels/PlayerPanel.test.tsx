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

const connections = (clock: Connections["clock"], away = ["a"]): Connections => ({ away, clock, extend: () => {}, kick: null });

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

describe("the vote to kick a player who isn't playing", () => {
  const kick = (change: Partial<NonNullable<Connections["kick"]>> = {}): Connections => ({
    ...connections(null, []),
    kick: { playerId: "a", votes: 1, needed: 2, voted: false, canVote: true, vote: () => {}, ...change },
  });

  it("shows the count and a Kick button on the player's card", () => {
    const page = html(kick());
    expect(page).toContain("Hasn&#x27;t played for a while");
    expect(page).toContain("1 of 2 agree");
    expect(page).toContain('aria-label="Kick Ann"');
  });

  it("has no Kick button for someone who can't vote, or who already has", () => {
    expect(html(kick({ canVote: false }))).not.toContain("Kick Ann");
    const voted = html(kick({ canVote: false, voted: true }));
    expect(voted).not.toContain("Kick Ann");
    expect(voted).toContain("You voted");
  });

  it("tells the player on the spot that they can stop it by playing", () => {
    const page = html(kick({ canVote: false }), "a");
    expect(page).toContain("play to stop it");
    expect(page).not.toContain("Kick Ann");
  });

  it("shows nothing when no vote is open", () => {
    expect(html(connections(null, []))).not.toContain("agree");
  });
});

describe("the robot mark", () => {
  const withBot = createGame({
    players: [
      { id: "a", name: "Ann", color: "#f00" },
      { id: "b", name: "Nimal", color: "#00f", bot: true },
    ],
    seed: "mark",
  });

  it("stands beside a computer player's name, and only there", () => {
    const page = renderToStaticMarkup(<PlayerPanel view={withBot} me="a" />);
    expect(page.match(/aria-label="Computer player"/g)).toHaveLength(1);
    expect(page.indexOf("Computer player")).toBeGreaterThan(page.indexOf("Nimal"));
    expect(renderToStaticMarkup(<PlayerPanel view={game} me="a" />)).not.toContain("Computer player");
  });
});

/** Which bots this browser plays online: all of them when it is the room's runner, none otherwise. */
import { describe, expect, it } from "vitest";
import type { Room } from "@game/shared";
import { botPersonality, botsToRun } from "./useOnlineBots.js";

const room = (runner?: string): Room =>
  ({
    code: "ABCD",
    seats: [
      { id: "a", name: "Ana", color: "#1" },
      { id: "n", name: "Nimal", color: "#2", bot: true },
      { id: "m", name: "Mei", color: "#3", bot: true },
    ],
    botRunner: runner,
  }) as unknown as Room;

describe("the bots a browser plays", () => {
  it("all of them for the runner, none for anyone else, and none while watching", () => {
    expect(Object.keys(botsToRun(room("a"), "a"))).toEqual(["n", "m"]);
    expect(botsToRun(room("a"), "b")).toEqual({});
    expect(botsToRun(room("a"), null)).toEqual({});
    expect(botsToRun(room(undefined), "a")).toEqual({});
    expect(botsToRun(null, "a")).toEqual({});
  });

  it("gives a bot the same style and skill in every browser, so a takeover plays the same", () => {
    expect(botPersonality("n")).toEqual(botPersonality("n"));
    expect(botsToRun(room("a"), "a").n).toEqual(botPersonality("n"));
    const styles = new Set(Array.from({ length: 40 }, (_, i) => botPersonality(`seat-${i}`).style));
    expect(styles.size).toBeGreaterThan(1);
    const { skill } = botPersonality("n");
    expect(skill).toBeGreaterThanOrEqual(0.6);
    expect(skill).toBeLessThanOrEqual(1);
  });
});

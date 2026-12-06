import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, MIN_PLAYERS } from "./index.js";

describe("default settings", () => {
  it("allows a valid player count", () => {
    expect(DEFAULT_SETTINGS.maxPlayers).toBeGreaterThanOrEqual(MIN_PLAYERS);
  });

  it("starts players with positive cash", () => {
    expect(DEFAULT_SETTINGS.startingCash).toBeGreaterThan(0);
  });
});

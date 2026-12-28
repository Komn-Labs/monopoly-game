/** A theme is only a look: which one a game uses never changes how it plays. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, DEFAULT_THEME, GameSetupError, OFFERED_THEMES, THEMES, createGame, isThemeId, knownTheme } from "./index.js";
import { playGame, standardPlans } from "./testing/gameCheck.js";

const players = [
  { id: "a", name: "Ann", color: "#ef4444" },
  { id: "b", name: "Bob", color: "#3b82f6" },
];

describe("themes", () => {
  it("have their own ids and names, and Model city is the default", () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    expect(new Set(THEMES.map((t) => t.name)).size).toBe(THEMES.length);
    expect(DEFAULT_SETTINGS.themeId).toBe("city");
    expect(createGame({ players }).settings.themeId).toBe("city");
  });

  it("offer players only finished ones, the default first", () => {
    expect(OFFERED_THEMES[0]!.id).toBe(DEFAULT_THEME);
    // Last Encore has its board, and gets its pieces and dice in 10.7.
    expect(OFFERED_THEMES.map((t) => t.id)).toEqual(["city"]);
  });

  it.each(["general", "nope", "", 1, null, undefined])("%j is not a theme", (value) => {
    expect(isThemeId(value)).toBe(false);
  });

  it("puts a game saved in a theme that no longer exists (General) in the default", () => {
    expect(knownTheme("general")).toBe("city");
    expect(knownTheme(undefined)).toBe("city");
    for (const { id } of THEMES) expect(knownTheme(id)).toBe(id);
  });

  it("can't be one that doesn't exist", () => {
    expect(() => createGame({ players, settings: { themeId: "nope" } as never })).toThrow(GameSetupError);
  });

  it("never change the game: the same seed plays the same in every theme", () => {
    const plan = standardPlans("themes", 60)[2]!;
    const runs = THEMES.map(({ id }) => playGame({ ...plan, settings: { themeId: id } }));
    for (const [i, run] of runs.entries()) {
      expect(run.problems).toEqual([]);
      expect(run.state.settings.themeId).toBe(THEMES[i]!.id);
      expect(run.steps).toEqual(runs[0]!.steps);
      expect({ ...run.state, settings: null }).toEqual({ ...runs[0]!.state, settings: null });
    }
  });
});

import { describe, expect, it } from "vitest";
import { keepsWholeGame } from "./whatToKeep.js";

const visitor = { oneScreen: false, installed: false, savesData: false, wifi: false };

describe("fetching the whole game for no internet", () => {
  it("is not for someone who only looks at the home page: it is 1.7 MB", () => {
    expect(keepsWholeGame(visitor)).toBe(false);
  });
  it("is for who plays on one screen, has it on their home screen, or is on Wi-Fi", () => {
    for (const why of ["oneScreen", "installed", "wifi"] as const) expect(keepsWholeGame({ ...visitor, [why]: true })).toBe(true);
  });
  it("is never done with the data saver", () => {
    expect(keepsWholeGame({ oneScreen: true, installed: true, wifi: true, savesData: true })).toBe(false);
  });
});

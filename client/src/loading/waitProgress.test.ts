/** The progress of a wait, its steps and its words; and the tips. */
import { describe, expect, it } from "vitest";
import { AUCTION_MS, JAIL_FINE, LAND_ON_START_BONUS, MAX_DOUBLES, PASS_START_BONUS, THEMES } from "@game/shared";
import type { PanelWait } from "../game/problems.js";
import { loadingTips, TIP_MS, tipAt } from "./loadingTips.js";
import { USUAL_WAKE_MS, currentStep, waitProgress, waitSteps, waitTimeNote } from "./waitProgress.js";

describe("the progress of a wait", () => {
  const timeline = Array.from({ length: 241 }, (_, i) => i * 500); // two minutes
  const stage = (ms: number): PanelWait => (ms < 3000 ? "connecting" : "waking");

  it("keeps moving and never goes back while the server wakes", () => {
    const shares = timeline.map((ms) => waitProgress(stage(ms), "server", ms));
    shares.slice(1).forEach((share, i) => expect(share).toBeGreaterThanOrEqual(shares[i]!));
    // Still moving after a usual minute: NN/g, a bar that stops looks stuck.
    expect(waitProgress("waking", "server", USUAL_WAKE_MS + 10_000)).toBeGreaterThan(waitProgress("waking", "server", USUAL_WAKE_MS));
  });

  it("never fills before the server answers, and fills when it does", () => {
    expect(Math.max(...timeline.map((ms) => waitProgress(stage(ms), "server", ms)))).toBeLessThan(0.93);
    expect(waitProgress("waking", "server", USUAL_WAKE_MS)).toBeGreaterThan(0.75);
    expect(waitProgress("connected", "server", 5000)).toBe(1);
    // Getting back into a game: the server answering isn't the end; the game arriving is.
    expect(waitProgress("connected", "rejoin", 5000)).toBeLessThan(1);
  });

  it("says how long it has been and what to expect, and when it is taking longer", () => {
    expect(waitTimeNote("connecting", 200)).toBe("Just a moment");
    expect(waitTimeNote("waking", 12_400)).toBe("12 s · usually under a minute");
    expect(waitTimeNote("waking", USUAL_WAKE_MS + 5000)).toContain("taking longer than usual");
    expect(waitTimeNote("connected", 0)).toBe("Ready");
  });

  it("goes through the steps: the page, the server, waking it, then ready", () => {
    expect([currentStep("connecting"), currentStep("waking"), currentStep("connected")]).toEqual([1, 2, 3]);
  });

  it("tells the steps in each theme's own words, the same number of them", () => {
    for (const { id } of THEMES) {
      for (const kind of ["server", "rejoin"] as const) expect(waitSteps(id, kind)).toHaveLength(4);
    }
    expect(waitSteps("city", "server")[2]!.label).toBe("Switching the streetlights on");
    expect(waitSteps("city", "rejoin")[3]!.label).toBe("Finding your seat");
  });
});

describe("the tips", () => {
  it("use the engine's own numbers", () => {
    const all = loadingTips("city").join(" ");
    for (const amount of [PASS_START_BONUS, LAND_ON_START_BONUS, JAIL_FINE]) expect(all).toContain(`$${amount}`);
    expect(all).toContain(`${MAX_DOUBLES} doubles in a row`);
    expect(all).toContain(`${AUCTION_MS / 1000} seconds`);
  });

  it("change every few seconds and go round", () => {
    const tips = loadingTips("city");
    expect(tipAt("city", 0, 0)).toBe(tips[0]);
    expect(tipAt("city", 0, TIP_MS)).toBe(tips[1]);
    expect(tipAt("city", tips.length - 1, TIP_MS)).toBe(tips[0]);
  });

  it("speak the words and the money of the theme the page is in", () => {
    const tips = loadingTips("kingdom").join(" ");
    for (const words of ["Pass Crown Gate for £200", "Stuck in the Dungeon? Pay £50", "Cottages go up evenly", "royal pardons"]) expect(tips).toContain(words);
    expect(tips).not.toMatch(/\$|jail|house/i);
  });
});

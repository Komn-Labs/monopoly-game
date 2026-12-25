import { describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/app", () => ({ App: {} }));
const { backStep } = await import("./backButton.js");

describe("the phone's Back button", () => {
  it("closes an open window first, on every page", () => {
    for (const page of ["home", "local", "room"] as const) expect(backStep(page, { window: true, online: true })).toBe("close");
  });

  it("never leaves an online room or game: the app goes to the background", () => {
    expect(backStep("room", { window: false, online: true })).toBe("leaveApp");
    // The address may be the home page's while the game is on the screen.
    expect(backStep("home", { window: false, online: true })).toBe("leaveApp");
  });

  it("goes to the home page from a game on one screen and from an invite, and leaves the app from there", () => {
    expect(backStep("local", { window: false, online: true })).toBe("home");
    expect(backStep("local", { window: false, online: false })).toBe("home");
    expect(backStep("room", { window: false, online: false })).toBe("home");
    for (const page of ["privacy", "terms"] as const) expect(backStep(page, { window: false, online: false })).toBe("home");
    expect(backStep("home", { window: false, online: false })).toBe("leaveApp");
  });
});

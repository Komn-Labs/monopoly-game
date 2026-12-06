import { describe, expect, it } from "vitest";
import { JAIL_INDEX, tileNamed } from "@game/shared";
import { headingBetween, vanRoute } from "./policeVan.js";

describe("headingBetween", () => {
  it("faces the way the board goes on each side", () => {
    expect(headingBetween(10, 11)).toBe("up"); // left column, going up
    expect(headingBetween(20, 21)).toBe("right"); // top row
    expect(headingBetween(30, 29)).toBe("left");
    expect(headingBetween(11, 10)).toBe("down");
  });
});

describe("vanRoute", () => {
  const goToJail = tileNamed("Go to Jail");
  const { out, back } = vanRoute(goToJail);

  it("drives from the Jail past Holiday to the Go to Jail tile", () => {
    expect(out.map((s) => s.position)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
    expect(out.slice(0, 10).every((s) => s.heading === "up")).toBe(true);
    expect(out.slice(10).every((s) => s.heading === "right")).toBe(true);
  });

  it("comes back the same way and ends at the Jail", () => {
    expect(back.map((s) => s.position)).toEqual([...out.map((s) => s.position)].reverse().slice(1).concat(JAIL_INDEX));
    expect(back.slice(0, 10).every((s) => s.heading === "left")).toBe(true);
    expect(back.slice(10).every((s) => s.heading === "down")).toBe(true);
  });
});

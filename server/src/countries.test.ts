import { describe, expect, it } from "vitest";
import { Countries, countryOf } from "./countries.js";

describe("the country", () => {
  it("is Cloudflare's two letters, or not known", () => {
    expect(["LK", "DE", "GB"].map(countryOf)).toEqual(["LK", "DE", "GB"]);
    // Cloudflare's unknown, Tor, none, and what no country is.
    for (const given of ["XX", "T1", "", null, undefined, "lk", "LKA", "L", "LK, DE", "<b>", "LK\n"]) expect(countryOf(given), String(given)).toBe("??");
  });

  it("is kept by seat until the seat or the room is gone", () => {
    const countries = new Countries();
    expect(countries.of("ABCD", "p1")).toBe("??");
    countries.sat("ABCD", "p1", "LK");
    countries.sat("ABCD", "p2", "DE");
    countries.sat("EFGH", "p3", "IN");
    countries.sat("ABCD", "p1", "GB"); // back, from another country
    expect([countries.of("ABCD", "p1"), countries.of("ABCD", "p2")]).toEqual(["GB", "DE"]);
    countries.left("ABCD", "p1");
    expect([countries.of("ABCD", "p1"), countries.of("ABCD", "p2")]).toEqual(["??", "DE"]);
    countries.closed("ABCD");
    expect([countries.of("ABCD", "p2"), countries.of("EFGH", "p3")]).toEqual(["??", "IN"]);
  });
});

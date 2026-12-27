import { describe, expect, it } from "vitest";
import { parseRoute } from "./route.js";
import { deviceName, firstPage, postCode } from "./visit.js";

describe("what the page says of itself when it connects", () => {
  it("a phone, a tablet, or a computer, also one with a small window", () => {
    expect(deviceName({ phone: true, touch: true })).toBe("phone");
    expect(deviceName({ phone: false, touch: true })).toBe("tablet");
    expect(deviceName({ phone: false, touch: false })).toBe("computer");
    expect(deviceName({ phone: true, touch: false })).toBe("computer");
  });

  it("the home page or an invite link, and never which room", () => {
    expect(firstPage(parseRoute("/", ""))).toBe("home");
    expect(firstPage(parseRoute("/room/KXBWQZ", ""))).toBe("invite");
  });

  it("the code of the post that opened the home page, and nothing else of the address", () => {
    const code = (path: string, search: string) => postCode(parseRoute(path, search), search);
    expect(code("/", "?ref=fb-a-01&fbclid=IwAR123")).toBe("fb-a-01");
    expect(code("/", "?ref=FB-A-01")).toBe("fb-a-01");
    for (const search of ["", "?ref=", "?ref=a%20b", `?ref=${"x".repeat(33)}`, "?fbclid=1"]) expect(code("/", search), search).toBeNull();
    expect(code("/room/KXBWQZ", "?ref=fb-a-01")).toBeNull();
    expect(code("/local", "?ref=fb-a-01")).toBeNull();
  });
});

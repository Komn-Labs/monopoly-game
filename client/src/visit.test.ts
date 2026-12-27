import { describe, expect, it } from "vitest";
import { parseRoute } from "./route.js";
import { deviceName, firstPage } from "./visit.js";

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
});

import { describe, expect, it } from "vitest";
import { GAME_NAME } from "../name.js";
import { canShareInvite, shareInvite, type ShareTools } from "./shareInvite.js";

const abort = () => Object.assign(new Error("Share canceled"), { name: "AbortError" });

function tools(change: Partial<ShareTools> = {}) {
  const shared: Array<{ title: string; text: string; url: string }> = [];
  const made: ShareTools = { touch: true, share: async (data) => void shared.push(data), ...change };
  return { shared, made };
}

describe("shareInvite", () => {
  it("opens the share sheet with the link, and says it was shared", async () => {
    const { shared, made } = tools();
    expect(await shareInvite("https://x.test/room/KXBW", "Join my game", made)).toBe("shared");
    expect(shared).toEqual([{ title: GAME_NAME, text: "Join my game", url: "https://x.test/room/KXBW" }]);
  });

  it("is not offered on a computer, even where the browser can share: Copy is what it expects", async () => {
    const { shared, made } = tools({ touch: false });
    expect(canShareInvite(made)).toBe(false);
    expect(await shareInvite("link", "text", made)).toBe("no");
    expect(shared).toEqual([]);
  });

  it("is not offered where the browser has no share sheet", async () => {
    const { made } = tools({ share: undefined });
    expect(canShareInvite(made)).toBe(false);
    expect(await shareInvite("link", "text", made)).toBe("no");
  });

  it("closing the sheet is not a failure: nothing is copied behind the player's back", async () => {
    const { made } = tools({ share: async () => Promise.reject(abort()) });
    expect(await shareInvite("link", "text", made)).toBe("cancelled");
  });

  it("a second press while the sheet is open copies nothing either", async () => {
    const { made } = tools({ share: async () => Promise.reject(new DOMException("Open already", "InvalidStateError")) });
    expect(await shareInvite("link", "text", made)).toBe("cancelled");
  });

  it("any other failure says to copy the link instead", async () => {
    const { made } = tools({ share: async () => Promise.reject(new DOMException("No", "NotAllowedError")) });
    expect(await shareInvite("link", "text", made)).toBe("no");
    expect(await shareInvite("link", "text", tools({ share: () => { throw new Error("broken"); } }).made)).toBe("no");
  });

  it("copies instead when the browser says the sheet can't take it", async () => {
    const { shared, made } = tools({ canShare: () => false });
    expect(await shareInvite("link", "text", made)).toBe("no");
    expect(shared).toEqual([]);
  });
});

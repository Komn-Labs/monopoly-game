/** The walking pieces' sheets, fetched in the background: this game's first, and never in the way. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAYER_COLORS } from "@game/shared";
import { tokenNameFor } from "../board/PlayerToken.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { TRIES } from "./heldPictures.js";
import { picturesOf } from "./pictures.js";
import { NEEDED_AT_ONCE, SLOW_MBPS, STUCK_MS, canSpare, measuredMbps, picturesFor, sheetLoader } from "./sheets.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A loader whose files come when told to, and what it asked for, in order. */
function setUp() {
  const asked: string[] = [];
  const coming = new Map<string, { arrive: () => void; fail: () => void }>();
  const can = { start: true, spare: true };
  const fetching = (how: string) => (url: string) => {
    asked.push(`${how} ${url}`);
    return new Promise<void>((resolve, reject) => coming.set(url, { arrive: resolve, fail: () => reject(new Error("lost")) }));
  };
  const loader = sheetLoader({ open: fetching("open"), store: fetching("store"), mayStart: () => can.start, maySpare: () => can.spare });
  const settle = () => vi.advanceTimersByTimeAsync(0);
  return {
    loader,
    asked,
    can,
    arrive: async (url: string) => (coming.get(url)!.arrive(), settle()),
    failForGood: async (url: string) => {
      for (let i = 0; i < TRIES; i++) {
        coming.get(url)!.fail();
        await vi.advanceTimersByTimeAsync(5000);
      }
    },
  };
}

describe("the order", () => {
  it("fetches what the game needs first, two at a time, then the others one at a time", async () => {
    const { loader, asked, arrive } = setUp();
    loader.want({ needed: ["a", "b", "c"], spare: ["a", "x", "y"] });
    expect(NEEDED_AT_ONCE).toBe(2);
    expect(asked).toEqual(["open a", "open b"]);
    await arrive("a");
    expect(asked).toEqual(["open a", "open b", "open c"]);
    await arrive("b");
    // Nothing spare while one the game needs is still on its way.
    expect(asked).toHaveLength(3);
    await arrive("c");
    expect(asked.slice(3)).toEqual(["store x"]);
    await arrive("x");
    expect(asked.slice(4)).toEqual(["store y"]);
    await arrive("y");
    expect(asked).toHaveLength(5);
  });

  it("a character picked in the lobby goes first, and one already stored is opened from there", async () => {
    const { loader, asked, arrive } = setUp();
    loader.want({ needed: [], spare: ["x", "y", "z"] });
    await arrive("x");
    expect(asked).toEqual(["store x", "store y"]);
    loader.want({ needed: ["z", "x"], spare: ["y"] });
    expect(asked.slice(2)).toEqual(["open z", "open x"]);
    // y arrives meanwhile: nothing spare starts until z and x are here.
    await arrive("y");
    expect(asked).toHaveLength(4);
  });

  it("doesn't fetch twice one that is being stored as it is picked", async () => {
    const { loader, asked, arrive } = setUp();
    loader.want({ needed: [], spare: ["x"] });
    loader.want({ needed: ["x"], spare: [] });
    expect(asked).toEqual(["store x"]);
    await arrive("x");
    expect(asked).toEqual(["store x", "open x"]);
    expect(loader.isOpen("x")).toBe(false);
    await arrive("x");
    expect(loader.isOpen("x")).toBe(true);
  });
});

describe("when it holds back", () => {
  it("starts nothing while the page is hidden or offline, and goes on after", async () => {
    const { loader, asked, can, arrive } = setUp();
    loader.want({ needed: ["a", "b", "c"], spare: [] });
    can.start = false;
    await arrive("a");
    loader.wake();
    expect(asked).toHaveLength(2);
    can.start = true;
    loader.wake();
    expect(asked).toEqual(["open a", "open b", "open c"]);
  });

  it("leaves the others alone when the connection can't spare it", async () => {
    const { loader, asked, can, arrive } = setUp();
    can.spare = false;
    loader.want({ needed: ["a"], spare: ["x"] });
    await arrive("a");
    expect(asked).toEqual(["open a"]);
  });

  it("goes on without one that keeps failing, and tries it again when the page is back", async () => {
    const { loader, asked, failForGood } = setUp();
    loader.want({ needed: ["a"], spare: ["x"] });
    await failForGood("a");
    expect(asked.filter((what) => what === "open a")).toHaveLength(TRIES);
    expect(loader.isOpen("a")).toBe(false);
    expect(asked.at(-1)).toBe("store x");
    loader.wake();
    expect(asked.at(-1)).toBe("open a");
  });

  it("gives up on one that never answers, so it can't hold up the others", async () => {
    const { loader, asked } = setUp();
    loader.want({ needed: ["a", "b", "c"], spare: [] });
    await vi.advanceTimersByTimeAsync(STUCK_MS - 1);
    expect(asked).toEqual(["open a", "open b"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toEqual(["open a", "open b", "open c"]);
  });

  it("tells the board as each arrives", async () => {
    const { loader, arrive } = setUp();
    const told = vi.fn();
    loader.subscribe(told);
    const before = loader.version();
    loader.want({ needed: ["a"], spare: [] });
    await arrive("a");
    expect(told).toHaveBeenCalledTimes(1);
    expect(loader.version()).not.toBe(before);
  });
});

describe("how good the connection is", () => {
  it("is measured over the time files were on their way, without those the browser had", () => {
    const file = (startTime: number, responseEnd: number, transferSize: number) => ({ startTime, responseEnd, transferSize });
    // Two at once for a second, a second of nothing, then one for a second: 500 KB in 2 s.
    const files = [file(2000, 3000, 250_000), file(0, 1000, 125_000), file(0, 1000, 125_000), file(1000, 1900, 0)];
    expect(measuredMbps(files)).toBeCloseTo(2);
    expect(measuredMbps([file(0, 1000, 5000)])).toBeUndefined();
    expect(measuredMbps([])).toBeUndefined();
  });

  it("spares nothing with the data saver, on a very slow network or when files came slowly", () => {
    expect(canSpare(undefined, undefined)).toBe(true);
    expect(canSpare({ saveData: false, effectiveType: "4g" }, SLOW_MBPS)).toBe(true);
    expect(canSpare({ saveData: true }, 50)).toBe(false);
    expect(canSpare({ effectiveType: "2g" }, undefined)).toBe(false);
    expect(canSpare(undefined, SLOW_MBPS - 0.1)).toBe(false);
  });
});

describe("Model city's sheets", () => {
  const color = (piece: string) => PLAYER_COLORS.find((c) => tokenNameFor(c.value) === piece)!.value;

  it("are needed for the characters in the game only, the one they wait in first", () => {
    const vesper = LOOKS.city.motions("vesper") as { walk: string; idle: string };
    const { needed, spare } = picturesFor(LOOKS.city, [color("car"), color("vesper")], { touch: false, saving: false });
    const first = picturesOf(LOOKS.city, [color("car"), color("vesper")]);
    expect(needed).toEqual([...first, ...LOOKS.city.laterPictures, vesper.idle, vesper.walk]);
    // The dog's and the cat's one each, Vaultor's and Vesper's two, after every piece's still pictures.
    expect(spare).toHaveLength(8 * 3 + 6);
  });

  it("never the walks of pieces nobody picked on a phone, and none at all with the data saver (13.7)", () => {
    const walks = (list: readonly string[]) => list.filter((url) => /\/(cat\/cat|dog\/dog|idle|walk)\.webp/.test(url));
    const colors = [color("dog"), color("car")];
    const phone = picturesFor(LOOKS.city, colors, { touch: true, saving: false });
    expect(walks(phone.needed)).toHaveLength(1);
    expect(walks(phone.spare)).toEqual([]);
    expect(phone.spare).toHaveLength(8 * 3);
    expect(walks(picturesFor(LOOKS.city, colors, { touch: false, saving: false }).spare)).toHaveLength(6);
    expect(walks(picturesFor(LOOKS.city, colors, { touch: true, saving: true }).needed)).toEqual([]);
  });
});

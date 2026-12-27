/** Asking the server for the open rooms: what each answer means, and how often it is asked. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askLive, repeatWhileShown } from "./live.js";

describe("askLive", () => {
  const answering = (status: number, body: string) => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

  it("sends the key, and gives the answer", async () => {
    const get = answering(200, JSON.stringify({ rooms: [] }));
    expect(await askLive("a-key", get)).toEqual({ ok: true, answer: { rooms: [] } });
    expect(get).toHaveBeenCalledWith("/admin/api/live", expect.objectContaining({ headers: { Authorization: "Bearer a-key" } }));
  });

  it("tells a wrong key from a server without one, and from a server out of reach", async () => {
    expect(await askLive("a-key", answering(401, "Wrong key"))).toEqual({ ok: false, why: "wrong-key" });
    expect(await askLive("a-key", answering(404, "Not found"))).toEqual({ ok: false, why: "not-set-up" });
    expect(await askLive("a-key", answering(500, ""))).toEqual({ ok: false, why: "unreachable" });
    expect(await askLive("a-key", answering(200, "<!DOCTYPE html>"))).toEqual({ ok: false, why: "unreachable" });
    expect(await askLive("a-key", answering(503, '{"problem":"This server has no stats database"}'))).toEqual({ ok: false, why: "no-stats" });
    // Cloudflare's own page, when the server is down.
    expect(await askLive("a-key", answering(503, "<!DOCTYPE html>"))).toEqual({ ok: false, why: "unreachable" });
    expect(await askLive("a-key", vi.fn().mockRejectedValue(new TypeError("no network")))).toEqual({ ok: false, why: "unreachable" });
  });

  it("knows without asking that a key the browser can't send is wrong", async () => {
    const get = answering(200, "{}");
    for (const key of ["", "ключ", "two words", "line\nbreak"]) expect(await askLive(key, get)).toEqual({ ok: false, why: "wrong-key" });
    expect(get).not.toHaveBeenCalled();
  });
});

describe("repeatWhileShown", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  class Page extends EventTarget {
    hidden = false;
    show(shown: boolean) {
      this.hidden = !shown;
      this.dispatchEvent(new Event("visibilitychange"));
    }
  }
  const started = (run: () => Promise<void> = async () => {}, page = new Page()) => {
    const asked = vi.fn(run);
    return { asked, page, stop: repeatWhileShown(asked, 5000, page as unknown as Document) };
  };

  it("runs at once and then after each wait, until it is stopped", async () => {
    const { asked, page, stop } = started();
    expect(asked).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked).toHaveBeenCalledTimes(3);
    stop();
    page.show(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveBeenCalledTimes(3);
  });

  it("stops while the page is hidden, and runs at once when it is back", async () => {
    const { asked, page } = started();
    await vi.advanceTimersByTimeAsync(1000);
    page.show(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveBeenCalledTimes(1);
    page.show(true);
    expect(asked).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked).toHaveBeenCalledTimes(3);
  });

  it("never asks twice at once: the wait begins when the answer is here", async () => {
    let answer = () => {};
    const { asked, page } = started(() => new Promise((done) => (answer = done)));
    page.show(false);
    page.show(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toHaveBeenCalledTimes(1);
    answer();
    await vi.advanceTimersByTimeAsync(4999);
    expect(asked).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveBeenCalledTimes(2);
  });
});

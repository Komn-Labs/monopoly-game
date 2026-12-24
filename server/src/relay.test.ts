import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REUSED_MS, cloudflareRelay } from "./relay.js";

const SERVERS = [{ urls: ["stun:stun.cloudflare.com:3478"] }, { urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "p" }];
const answering = (body: unknown, status = 201) => vi.fn(async (..._: Parameters<typeof fetch>) => Response.json(body, { status }));

describe("the relay's name and password", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("are asked for with the key, and used again for an hour", async () => {
    const ask = answering({ iceServers: SERVERS });
    const relay = cloudflareRelay("the-id", "the-secret", ask);
    expect(await relay()).toEqual(SERVERS);
    const [url, request] = ask.mock.calls[0]!;
    expect(url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/the-id/credentials/generate-ice-servers");
    expect(request).toMatchObject({ method: "POST", headers: { Authorization: "Bearer the-secret" } });
    vi.advanceTimersByTime(REUSED_MS - 1);
    await relay();
    expect(ask).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await relay();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("are none, and asked for again next time, when the answer isn't right", async () => {
    for (const ask of [answering({}, 403), answering({ iceServers: "x" }), answering({ iceServers: [SERVERS[0]] }), answering({ iceServers: [{ urls: 5, credential: "p" }] }), vi.fn(async () => { throw new Error("offline"); })]) {
      const relay = cloudflareRelay("id", "secret", ask);
      expect(await relay()).toBeNull();
      await relay();
      expect(ask).toHaveBeenCalledTimes(2);
    }
  });
});

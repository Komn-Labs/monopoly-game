/** Web Push, checked against the standards: RFC 8291's own example, a browser's side of the encryption, and the signature a service checks. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notice, PushAddress } from "@game/shared";
import { checkAddress, encrypted, webPush, type KeyPair } from "./push.js";

const bytes = (text: string) => Uint8Array.from(Buffer.from(text, "base64url"));
const base64 = (data: Uint8Array | ArrayBuffer) => Buffer.from(data as ArrayBuffer).toString("base64url");
const CURVE = { name: "ECDH", namedCurve: "P-256" };
const DIFFIE = ["deriveBits"] as const;

/** A key pair from its two numbers, as the RFC gives them. */
async function pairOf(publicKey: string, privateKey: string): Promise<KeyPair> {
  const point = bytes(publicKey);
  const jwk = { kty: "EC", crv: "P-256", x: base64(point.slice(1, 33)), y: base64(point.slice(33)) };
  return {
    publicKey: await crypto.subtle.importKey("jwk", jwk, CURVE, true, []),
    privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: privateKey }, CURVE, true, [...DIFFIE]),
  };
}

/** RFC 8291, section 5 and appendix A. */
const EXAMPLE = {
  text: "When I grow up, I want to be a watermelon",
  ours: ["BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"],
  theirs: ["BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94"],
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
} as const;

/** The browser's side (RFC 8291, section 3), written apart from the server's: what the notice says when it arrives. */
async function read(body: Uint8Array, browser: KeyPair, auth: string): Promise<string> {
  const [salt, server, sealed] = [body.slice(0, 16), body.slice(21, 86), body.slice(86)];
  const own = new Uint8Array((await crypto.subtle.exportKey("raw", browser.publicKey)) as ArrayBuffer);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", server, CURVE, false, []) }, browser.privateKey, 256);
  const { hkdfSync, createDecipheriv } = await import("node:crypto");
  const secret = hkdfSync("sha256", new Uint8Array(shared), bytes(auth), Buffer.concat([Buffer.from("WebPush: info\0"), own, server]), 32);
  const key = hkdfSync("sha256", new Uint8Array(secret), salt, "Content-Encoding: aes128gcm\0", 16);
  const nonce = hkdfSync("sha256", new Uint8Array(secret), salt, "Content-Encoding: nonce\0", 12);
  const open = createDecipheriv("aes-128-gcm", new Uint8Array(key), new Uint8Array(nonce));
  open.setAuthTag(sealed.slice(-16));
  const plain = Buffer.concat([open.update(sealed.slice(0, -16)), open.final()]);
  expect(plain.at(-1)).toBe(2);
  return plain.subarray(0, -1).toString();
}

const newPair = async () => (await crypto.subtle.generateKey(CURVE, true, [...DIFFIE])) as KeyPair;
const pointOf = async (pair: KeyPair) => base64((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
const AUTH = base64(crypto.getRandomValues(new Uint8Array(16)));

describe("encrypting a notice", () => {
  it("gives the RFC's own answer for the RFC's own example", async () => {
    const own = await pairOf(...EXAMPLE.ours);
    expect(base64(await encrypted({ p256dh: EXAMPLE.theirs[0], auth: EXAMPLE.auth }, EXAMPLE.text, own, bytes(EXAMPLE.salt)))).toBe(EXAMPLE.body);
  });

  it("can be read by the browser it is for, is different every time, and by no other", async () => {
    const browser = await newPair();
    const to = { p256dh: await pointOf(browser), auth: AUTH };
    const [one, two] = [await encrypted(to, "It’s your turn"), await encrypted(to, "It’s your turn")];
    expect(await read(one, browser, AUTH)).toBe("It’s your turn");
    expect(base64(one)).not.toBe(base64(two));
    await expect(read(one, await newPair(), AUTH)).rejects.toThrow();
  });
});

describe("a browser's address", () => {
  const good = { endpoint: "https://fcm.googleapis.com/fcm/send/abc:123", p256dh: EXAMPLE.theirs[0], auth: EXAMPLE.auth };
  it("is one of a known push service", () => {
    expect(checkAddress(good)).toEqual(good);
    for (const host of ["jmt17.google.com", "web.push.apple.com", "updates.push.services.mozilla.com", "wns2-am3p.notify.windows.com"]) expect(checkAddress({ ...good, endpoint: `https://${host}/x` })?.endpoint).toBe(`https://${host}/x`);
  });

  it("is refused if the server would ask anything else: another site, this server's own network, or a host that only looks right", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const endpoint of [
      "https://example.com/x",
      "http://fcm.googleapis.com/x",
      "https://localhost/x",
      "https://169.254.169.254/latest",
      "https://fcm.googleapis.com.example.com/x",
      "https://example.com/?fcm.googleapis.com",
      "https://example.com#.fcm.googleapis.com",
      "https://example.com\\.fcm.googleapis.com/x",
      "https://fcm.googleapis.com@example.com/x",
      "https://user:pass@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://notfcm.googleapis.com/x",
      "https://google.com/x",
      "https://mail.google.com/x",
      "https://jmt17.google.com.example.com/x",
      "file:///etc/passwd",
      "not an address",
      `https://fcm.googleapis.com/${"x".repeat(1_000)}`,
      42,
      undefined,
    ])
      expect(checkAddress({ ...good, endpoint }), String(endpoint)).toBeNull();
    // Which host it was is in the log, the address itself is not.
    expect(warned).toHaveBeenCalledWith("An address for notifications was refused: mail.google.com is no push service we know");
    expect(warned.mock.calls.flat().join()).not.toContain("/x");
    warned.mockRestore();
  });

  it("is refused without the two keys a notice is encrypted with", () => {
    for (const wrong of [{ p256dh: "" }, { p256dh: EXAMPLE.auth }, { p256dh: base64(new Uint8Array(65)) }, { p256dh: 5 }, { auth: "" }, { auth: "a b" }, { auth: undefined }, { auth: base64(new Uint8Array(17)) }]) {
      expect(checkAddress({ ...good, ...wrong }), JSON.stringify(wrong)).toBeNull();
    }
    for (const nothing of [null, undefined, "x", 1, []]) expect(checkAddress(nothing)).toBeNull();
  });
});

describe("sending a notice", () => {
  const NOTICE: Notice = { kind: "offer", code: "KXBW", from: "Ann" };
  const HOW = { ttlS: 90, topic: "KXBW-offer" };
  let browser: KeyPair;
  let to: PushAddress;
  let keys: [string, string];
  let now: number;
  const asked = vi.fn<(url: string, how: RequestInit & { headers: Record<string, string>; body: Uint8Array }) => Promise<Response>>();
  const sender = () => webPush(...keys, "mailto:someone@example.com", asked as never, () => now)!;

  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    browser = await newPair();
    to = { endpoint: "https://web.push.apple.com/abc", p256dh: await pointOf(browser), auth: AUTH };
    const ours = await newPair();
    keys = [await pointOf(ours), (await crypto.subtle.exportKey("jwk", ours.privateKey)).d!];
    now = Date.UTC(2026, 11, 27);
    asked.mockReset().mockImplementation(async () => new Response(null, { status: 201 }));
  });
  afterEach(() => void vi.restoreAllMocks());

  it("hands it to the service, encrypted, and only the newest of its topic", async () => {
    expect(await sender().send(to, NOTICE, HOW)).toBe("sent");
    const [url, { method, headers, body, redirect }] = asked.mock.calls[0]!;
    expect([url, method, redirect]).toEqual([to.endpoint, "POST", "manual"]);
    expect(headers).toMatchObject({ "Content-Encoding": "aes128gcm", TTL: "90", Urgency: "high", Topic: "KXBW-offer" });
    expect(Buffer.from(body).toString("latin1")).not.toContain("Ann");
    expect(JSON.parse(await read(body, browser, AUTH))).toEqual(NOTICE);
  });

  it("signs for that service, for less than a day, with the key the browser was given", async () => {
    const push = sender();
    await push.send(to, NOTICE, HOW);
    const { header, claims, signature, key } = /^vapid t=(?<header>[^.]+)\.(?<claims>[^.]+)\.(?<signature>[^,]+), k=(?<key>.+)$/.exec(asked.mock.calls[0]![1].headers.Authorization!)!.groups!;
    expect(key).toBe(push.key);
    expect(JSON.parse(Buffer.from(header!, "base64url").toString())).toEqual({ typ: "JWT", alg: "ES256" });
    const said = JSON.parse(Buffer.from(claims!, "base64url").toString());
    expect(said).toMatchObject({ aud: "https://web.push.apple.com", sub: "mailto:someone@example.com" });
    expect(said.exp - now / 1000).toBeGreaterThan(3600);
    expect(said.exp - now / 1000).toBeLessThan(24 * 3600);
    const check = await crypto.subtle.importKey("raw", bytes(key!), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, check, bytes(signature!), new TextEncoder().encode(`${header}.${claims}`))).toBe(true);
  });

  it("uses a signature again for hours, never one that is nearly over, and one for each service", async () => {
    const push = sender();
    const used = () => asked.mock.calls.at(-1)![1].headers.Authorization;
    await push.send(to, NOTICE, HOW);
    const first = used();
    now += 5 * 60 * 60_000;
    await push.send(to, NOTICE, HOW);
    expect(used()).toBe(first);
    await push.send({ ...to, endpoint: "https://fcm.googleapis.com/x" }, NOTICE, HOW);
    expect(used()).not.toBe(first);
    now += 5 * 60 * 60_000;
    await push.send(to, NOTICE, HOW);
    expect(used()).not.toBe(first);
  });

  it("says when the browser took its address back, and when it couldn't be sent, without naming the address", async () => {
    for (const status of [404, 410]) {
      asked.mockResolvedValueOnce(new Response(null, { status }));
      expect(await sender().send(to, NOTICE, HOW)).toBe("gone");
    }
    for (const status of [302, 400, 403, 429, 500]) {
      asked.mockResolvedValueOnce(new Response("no", { status }));
      expect(await sender().send(to, NOTICE, HOW)).toBe("failed");
    }
    asked.mockRejectedValueOnce(new TypeError(`fetch failed for ${to.endpoint}`));
    expect(await sender().send(to, NOTICE, HOW)).toBe("failed");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("/abc");
  });

  it("isn't there without a real key pair", () => {
    for (const [open, secret] of [["", ""], ["abc", keys[1]], [keys[0], "abc"], [keys[1], keys[0]]] as const) expect(webPush(open, secret, "mailto:a@example.com")).toBeUndefined();
  });
});

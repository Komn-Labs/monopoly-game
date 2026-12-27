/**
 * Sends a notice to a player whose page is hidden (13.9), by Web Push: the server hands it to the service of the player's own
 * browser (Google's, Apple's, Mozilla's or Microsoft's), and that one wakes the browser. The notice is encrypted for that
 * browser alone (RFC 8291, `aes128gcm` of RFC 8188), so the service in between can't read it, and signed with this game's
 * key pair (VAPID, RFC 8292), so nobody else can send to it.
 *
 * An address is what a browser says, so anything could be in it: only the known services are ever asked (`checkAddress`).
 * Plain code on the Web Crypto that Node and Cloudflare both have; worker.ts gives it the keys.
 */
import type { Notice, PushAddress } from "@game/shared";

/** What came of it: `gone`: the browser took its address back, so it is of no more use. */
export type Pushed = "sent" | "gone" | "failed";

/** `ttlS`: how long the service keeps it for a phone that is off. Of one `topic` it keeps only the newest. Never rejects. */
export type SendPush = (to: PushAddress, notice: Notice, how: { ttlS: number; topic: string }) => Promise<Pushed>;

export interface Pusher {
  /** The public key, which a browser needs to make an address only we can send to. */
  key: string;
  send: SendPush;
}

/**
 * The push services of the browsers there are: these hosts, or anything under them. Google has two: Chromium gives the second to every
 * build that isn't stable Chrome (its push_messaging_utils.cc): Chrome Beta, and Brave.
 */
const SERVICES = ["fcm.googleapis.com", "jmt17.google.com", "push.apple.com", "push.services.mozilla.com", "notify.windows.com"];
const LONGEST_ENDPOINT = 1_000;
const GIVE_UP_MS = 5_000;
/** How long a signature is used; a service takes one of at most a day. */
const SIGNED_FOR_MS = 12 * 60 * 60_000;
const POINT_BYTES = 65;
const SECRET_BYTES = 32;
const AUTH_BYTES = 16;

type Bytes = Uint8Array<ArrayBuffer>;
export interface KeyPair {
  publicKey: CryptoKey;
  privateKey: CryptoKey;
}
const text = (value: string): Bytes => new TextEncoder().encode(value) as Bytes;
const toBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");
/** The bytes, or null if it isn't base64url of so many bytes. */
function fromBase64(value: unknown, length: number): Bytes | null {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  const bytes = Uint8Array.from(Buffer.from(value, "base64url"));
  return bytes.length === length ? bytes : null;
}
const isPoint = (bytes: Bytes | null): bytes is Bytes => bytes !== null && bytes[0] === 4;

function joined(...parts: Uint8Array[]): Bytes {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** A browser's address as it should be, or null. The host is read as the request will read it, never by its text. */
export function checkAddress(value: unknown): PushAddress | null {
  if (typeof value !== "object" || value === null) return null;
  const { endpoint, p256dh, auth } = value as Record<string, unknown>;
  if (typeof endpoint !== "string" || endpoint.length > LONGEST_ENDPOINT || !URL.canParse(endpoint)) return null;
  const { protocol, hostname, port, username, password, href } = new URL(endpoint);
  if (protocol !== "https:" || port !== "" || username !== "" || password !== "") return null;
  if (!SERVICES.some((service) => hostname === service || hostname.endsWith(`.${service}`))) {
    // A browser may move to a new host: the log is where that shows.
    console.warn(`An address for notifications was refused: ${hostname.slice(0, 100)} is no push service we know`);
    return null;
  }
  if (!isPoint(fromBase64(p256dh, POINT_BYTES)) || !fromBase64(auth, AUTH_BYTES)) return null;
  return { endpoint: href, p256dh: p256dh as string, auth: auth as string };
}

const CURVE = { name: "ECDH", namedCurve: "P-256" };

async function hkdf(secret: Bytes, salt: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** The body for this browser: only it can read it. A new key pair and salt each time; tests give the ones of the RFC's example. */
export async function encrypted(to: Pick<PushAddress, "p256dh" | "auth">, message: string, own?: KeyPair, salt: Bytes = crypto.getRandomValues(new Uint8Array(16))): Promise<Bytes> {
  const theirs = fromBase64(to.p256dh, POINT_BYTES)!;
  const { publicKey, privateKey } = own ?? ((await crypto.subtle.generateKey(CURVE, true, ["deriveBits"])) as KeyPair);
  const ours: Bytes = new Uint8Array((await crypto.subtle.exportKey("raw", publicKey)) as ArrayBuffer);
  const shared: Bytes = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, CURVE, false, []) }, privateKey, 256));
  const secret = await hkdf(shared, fromBase64(to.auth, AUTH_BYTES)!, joined(text("WebPush: info\0"), theirs, ours), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(secret, salt, text("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(secret, salt, text("Content-Encoding: nonce\0"), 12);
  // 2: the last (and only) record.
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, joined(text(message), Uint8Array.of(2)));
  // The record's size (4096) and our public key stand before it.
  return joined(salt, Uint8Array.of(0, 0, 16, 0, POINT_BYTES), ours, new Uint8Array(sealed));
}

/** A new key pair for `webPush`, as text (scripts/push-keys.ts, and the checks). */
export async function newPushKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const { publicKey, privateKey } = (await crypto.subtle.generateKey(CURVE, true, ["deriveBits"])) as KeyPair;
  const { d } = await crypto.subtle.exportKey("jwk", privateKey);
  return { publicKey: toBase64(new Uint8Array((await crypto.subtle.exportKey("raw", publicKey)) as ArrayBuffer)), privateKey: d! };
}

/**
 * The sender, given this game's key pair (`npm run push:keys` makes one) and where a push service can write to whoever runs the
 * game; undefined if the keys are no key pair.
 */
export function webPush(publicKey: string, secretKey: string, contact: string, ask: typeof fetch = (...request) => fetch(...request), now: () => number = Date.now): Pusher | undefined {
  const point = fromBase64(publicKey, POINT_BYTES);
  const secret = fromBase64(secretKey, SECRET_BYTES);
  if (!isPoint(point) || !secret) {
    console.error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not a key pair: notifications can't be sent. Make them with `npm run push:keys`.");
    return undefined;
  }
  const signingKey = crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: toBase64(point.slice(1, 33)), y: toBase64(point.slice(33)), d: toBase64(secret) },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  signingKey.catch(() => {}); // Each send says so.

  /** Says to one service who we are; used again for hours. */
  const signatures = new Map<string, { header: string; until: number }>();
  const signed = async (service: string): Promise<string> => {
    const kept = signatures.get(service);
    if (kept && kept.until - now() > SIGNED_FOR_MS / 2) return kept.header;
    const until = now() + SIGNED_FOR_MS;
    const claims = [{ typ: "JWT", alg: "ES256" }, { aud: service, exp: Math.floor(until / 1000), sub: contact }].map((part) => toBase64(text(JSON.stringify(part)))).join(".");
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await signingKey, text(claims));
    const header = `vapid t=${claims}.${toBase64(new Uint8Array(signature))}, k=${toBase64(point)}`;
    // The services are few; the hosts under them could be many.
    if (signatures.size >= 100) signatures.clear();
    signatures.set(service, { header, until });
    return header;
  };

  return {
    key: toBase64(point),
    send: async (to, notice, { ttlS, topic }) => {
      const { origin } = new URL(to.endpoint);
      try {
        const answer = await ask(to.endpoint, {
          method: "POST",
          headers: { Authorization: await signed(origin), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(ttlS), Urgency: "high", Topic: topic },
          body: await encrypted(to, JSON.stringify(notice)),
          // A service never sends us on to another address.
          redirect: "manual",
          signal: AbortSignal.timeout(GIVE_UP_MS),
        });
        await answer.body?.cancel();
        if (answer.ok) return "sent";
        if (answer.status === 404 || answer.status === 410) return "gone";
        throw new Error(`status ${answer.status}`);
      } catch (error) {
        // Never the address itself: who has it could be found by it.
        const why = error instanceof Error && /^status \d+$/.test(error.message) ? error.message : (error as Error)?.name;
        console.error(`A notification couldn't be sent through ${origin}: ${why}`);
        return "failed";
      }
    },
  };
}

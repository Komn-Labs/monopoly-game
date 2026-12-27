/** What the service worker keeps, given stores that hold plain answers instead of the browser's. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Kept, type Build } from "./kept.js";

const SITE = "https://game.test";
const pathOf = (asked: RequestInfo): string => new URL(typeof asked === "string" ? asked : asked.url, SITE).pathname;

class Store {
  readonly items = new Map<string, Response>();
  match = async (asked: RequestInfo) => this.items.get(pathOf(asked))?.clone();
  put = async (asked: RequestInfo, answer: Response) => void this.items.set(pathOf(asked), answer);
  delete = async (asked: RequestInfo) => this.items.delete(pathOf(asked));
  keys = async () => [...this.items.keys()].map((path) => ({ url: SITE + path }) as Request);
}
class Stores {
  readonly all = new Map<string, Store>();
  open = async (name: string) => this.all.get(name) ?? (this.all.set(name, new Store()), this.all.get(name)!);
  keys = async () => [...this.all.keys()];
  delete = async (name: string) => this.all.delete(name);
  match = async (asked: RequestInfo) => {
    for (const store of this.all.values()) if (store.items.has(pathOf(asked))) return store.match(asked);
    return undefined;
  };
}

const build = (name: string, more: string[] = []): Build => ({
  name,
  entry: `/assets/index-${name}.js`,
  shell: [`/assets/index-${name}.js`, "/assets/style.css"],
  files: [`/assets/index-${name}.js`, "/assets/style.css", "/assets/coin.webp", "/assets/walk.webp", ...more],
});

let stores: Stores;
/** The server's files now; a missing one is a 404, and `null` has no connection. */
let server: Map<string, string> | null;
const fetched = vi.fn();
const get = async (asked: RequestInfo): Promise<Response> => {
  const path = pathOf(asked);
  fetched(path);
  if (!server) throw new TypeError("Failed to fetch");
  const body = server.get(path);
  return body === undefined ? new Response("Not found", { status: 404 }) : new Response(body);
};
const deploy = (name: string) => (server = new Map([["/", `<script src="/assets/index-${name}.js">`], ...build(name).files.map((path) => [path, `${path} by ${name}`] as const)]));
const kept = (name: string, more?: string[]) => new Kept(stores as unknown as CacheStorage, get, build(name, more));
const asks = (worker: Kept, path: string, mode: RequestMode = "no-cors", method = "GET") => worker.answer({ url: SITE + path, method, mode }, SITE);
const text = async (worker: Kept, path: string, mode?: RequestMode) => (await asks(worker, path, mode)!()).text();

beforeEach(() => {
  stores = new Stores();
  fetched.mockClear();
  deploy("one");
});

describe("installing", () => {
  it("keeps the page and what no page opens without, so every address opens with no connection", async () => {
    const worker = kept("one");
    await worker.install();
    server = null;
    for (const address of ["/", "/local", "/room/KXBWQZ", "/privacy"]) expect(await text(worker, address, "navigate")).toContain("index-one.js");
    expect(await text(worker, "/assets/index-one.js")).toBe("/assets/index-one.js by one");
    await expect(asks(worker, "/assets/coin.webp")!()).rejects.toThrow();
  });

  it("fails when a file is missing, or the page is of another build already", async () => {
    server!.delete("/assets/style.css");
    await expect(kept("one").install()).rejects.toThrow("404");
    deploy("two");
    server!.set("/assets/index-one.js", "still there");
    await expect(kept("one").install()).rejects.toThrow("another build");
  });
});

describe("answering", () => {
  it("leaves the server's own addresses, other sites and anything sent to the browser", () => {
    const worker = kept("one");
    for (const path of ["/socket?version=1", "/health", "/app/game.zip"]) expect(asks(worker, path, "navigate")).toBeNull();
    expect(asks(worker, "/assets/coin.webp", "no-cors", "POST")).toBeNull();
    expect(asks(worker, "/something-else.txt")).toBeNull();
    expect(worker.answer({ url: "https://other.test/assets/coin.webp", method: "GET", mode: "cors" }, SITE)).toBeNull();
  });

  it("keeps a file once it was used, and never a missing one", async () => {
    const worker = kept("one");
    expect(await text(worker, "/assets/walk.webp")).toBe("/assets/walk.webp by one");
    await vi.waitFor(async () => expect(await stores.match("/assets/walk.webp")).toBeDefined());
    expect((await asks(worker, "/assets/old-name.webp")!()).status).toBe(404);
    server = null;
    expect(await text(worker, "/assets/walk.webp")).toBe("/assets/walk.webp by one");
    await expect(asks(worker, "/assets/old-name.webp")!()).rejects.toThrow();
  });

  it("keeps the pictures of a game when asked, only what is built, each fetched once", async () => {
    const worker = kept("one");
    await worker.keep(["/assets/coin.webp", "/health"]);
    await worker.keep(["/assets/coin.webp"]);
    expect(fetched.mock.calls).toEqual([["/assets/coin.webp"]]);
    server = null;
    expect(await text(worker, "/assets/coin.webp")).toBe("/assets/coin.webp by one");
    await expect(worker.keep(["/assets/walk.webp"])).resolves.toBeUndefined();
  });
});

describe("a new version", () => {
  it("takes what is still used from the one before, and drops what is older than that", async () => {
    const one = kept("one");
    await one.install();
    await one.takeOver();
    await one.keep(["/assets/coin.webp"]);
    deploy("two");
    const two = kept("two");
    await two.install();
    fetched.mockClear();
    await two.takeOver();
    // A tab with the old page still open gets its own script, gone from the server.
    expect(await text(two, "/assets/index-one.js")).toBe("/assets/index-one.js by one");
    expect(await text(two, "/assets/coin.webp")).toBe("/assets/coin.webp by one");
    expect(fetched).not.toHaveBeenCalled();
    expect(await text(two, "/", "navigate")).toContain("index-two.js");

    deploy("three");
    const three = kept("three");
    await three.install();
    await three.takeOver();
    expect(await stores.keys()).toEqual(["game-two", "game-three"]);
    expect(await stores.all.get("game-three")!.match("/assets/coin.webp")).toBeDefined();
    expect(await stores.all.get("game-three")!.match("/assets/index-one.js")).toBeUndefined();
  });

  it("leaves what isn't its own alone", async () => {
    await stores.open("someone-else");
    await kept("one").install();
    await kept("one").takeOver();
    expect(await stores.keys()).toEqual(["someone-else", "game-one"]);
  });

  it("when it can't be installed, the next page comes from the server", async () => {
    const one = kept("one");
    await one.install();
    deploy("two");
    await one.forgetPage();
    expect(await text(one, "/", "navigate")).toContain("index-two.js");
    // Not kept: its files are another build's.
    server = null;
    await expect(text(one, "/", "navigate")).rejects.toThrow();
  });

  it("a page forgotten by an old tab, though this build is the newest, is kept again at the next opening", async () => {
    const one = kept("one");
    await one.install();
    await one.forgetPage();
    expect(await text(one, "/local", "navigate")).toContain("index-one.js");
    server = null;
    expect(await text(one, "/local", "navigate")).toContain("index-one.js");
  });

  it("one that was fetched and never ran doesn't push out the files of the one still open in a tab", async () => {
    for (const name of ["one", "two", "three"]) {
      deploy(name);
      await kept(name).install();
      if (name !== "two") await kept(name).takeOver();
    }
    expect(await stores.keys()).toEqual(["game-one", "game-three"]);
    expect(await text(kept("three"), "/assets/index-one.js")).toBe("/assets/index-one.js by one");
  });
});

describe("a browser that can't read what it kept", () => {
  it("gets the page and its files from the server", async () => {
    const broken = async () => Promise.reject(new DOMException("Unexpected internal error.", "UnknownError"));
    const worker = kept("one");
    await worker.install();
    stores.open = broken;
    stores.match = broken;
    expect(await text(worker, "/", "navigate")).toContain("index-one.js");
    expect(await text(worker, "/assets/coin.webp")).toBe("/assets/coin.webp by one");
  });
});

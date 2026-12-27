/**
 * What the service worker keeps on the phone, so that the game opens at once and one on a single screen is played with no
 * connection (13.8). Each build keeps its files in a store of its own:
 *
 *   - its page, script, styles and letters as it is installed: all of them, or it isn't installed;
 *   - the pictures of a game when the page asks for them (`keep`), and any other built file once it was used.
 *
 * A built file has its contents' hash in its name, so one that is kept never goes out of date. The page does: it is always the
 * kept one, and a new build waits until the player takes it (updates.ts) or has closed every page of the old one.
 *
 * Plain code that is given the browser's stores, so it is tested without a service worker (worker.ts is the real one).
 */

/** What a build is made of; `client/appFiles.ts` writes it into the built service worker. */
export interface Build {
  /** Different for every build. */
  name: string;
  /** The script the page starts. */
  entry: string;
  /** What no page works without. */
  shell: readonly string[];
  /** Every built file. Only those with their contents' hash in the name: any other would stay the old one for ever. */
  files: readonly string[];
}

const STORE = "game-";
const PAGE = "/";
/** In the store of a build that has run. */
const TAKEN = "/taken-over";
/** Answered by the server only: the live connection, its health, and the Android app's files. */
const SERVER_ONLY = ["/socket", "/health", "/app/"];

/** A file is the same file whatever the browser says it can read. */
const ANY = { ignoreVary: true };

type Fetch = (request: RequestInfo, how?: RequestInit) => Promise<Response>;

export class Kept {
  private readonly own: string;
  private readonly files: ReadonlySet<string>;

  constructor(
    private readonly stores: CacheStorage,
    private readonly fetch: Fetch,
    private readonly build: Build,
  ) {
    this.own = STORE + build.name;
    this.files = new Set(build.files);
  }

  /** Fetches the page and all it needs. It fails if anything is missing: the version before then goes on, and the browser tries again later. */
  async install(): Promise<void> {
    const store = await this.stores.open(this.own);
    const page = await this.good(PAGE, { cache: "no-cache" });
    // A deploy between this service worker and its page: the page would be of another build than the files.
    if (!(await page.clone().text()).includes(this.build.entry)) throw new Error("The page is of another build");
    await Promise.all(this.build.shell.map(async (path) => store.put(path, await this.good(path))));
    await store.put(PAGE, page);
  }

  /**
   * This build takes over. It takes what the ones before kept and it still uses, so nothing is fetched twice. The store of the
   * last one that ran stays for one more round: a page of it may still be open in another tab, and its files are gone from the
   * server. (One that was only fetched, and passed over for this one, has no page.)
   */
  async takeOver(): Promise<void> {
    const store = await this.stores.open(this.own);
    const before = (await this.stores.keys()).filter((name) => name.startsWith(STORE) && name !== this.own);
    let last: string | undefined;
    for (const name of before) {
      const old = await this.stores.open(name);
      for (const request of await old.keys()) {
        const { pathname } = new URL(request.url);
        if (!this.files.has(pathname) || (await store.match(pathname, ANY))) continue;
        const file = await old.match(request, ANY);
        if (file) await store.put(pathname, file);
      }
      if (await old.match(TAKEN)) last = name;
    }
    await store.put(TAKEN, new Response(""));
    await Promise.all(before.filter((name) => name !== last).map((name) => this.stores.delete(name)));
  }

  /** The answer to something the page asks for, or null to leave it to the browser. */
  answer(request: { url: string; method: string; mode: RequestMode }, origin: string): (() => Promise<Response>) | null {
    const { pathname, origin: asked } = new URL(request.url);
    if (request.method !== "GET" || asked !== origin || SERVER_ONLY.some((path) => pathname.startsWith(path))) return null;
    // Every address of the game is the one page (route.ts).
    if (request.mode === "navigate") return () => this.page();
    return this.files.has(pathname) || pathname.startsWith("/assets/") ? () => this.file(pathname) : null;
  }

  /** With stores that can't be read (a full or damaged disk) everything comes from the server, as without a service worker. */
  private async page(): Promise<Response> {
    const store = await this.stores.open(this.own).catch(() => undefined);
    const kept = await store?.match(PAGE, ANY).catch(() => undefined);
    if (kept) return kept;
    const page = await this.fetch(PAGE);
    // Forgotten (`forgetPage`), and this build is the newest after all: kept again, or the game would never open without a connection.
    if (store && page.ok && (await page.clone().text()).includes(this.build.entry)) await store.put(PAGE, page.clone()).catch(() => {});
    return page;
  }

  private async file(path: string): Promise<Response> {
    // In any build's store: a page of the build before may ask for its own.
    const kept = await this.stores.match(path, ANY).catch(() => undefined);
    if (kept) return kept;
    const file = await this.fetch(path);
    if (file.ok && this.files.has(path)) {
      const copy = file.clone();
      // A phone with no room left plays on without keeping it.
      void this.stores.open(this.own).then((store) => store.put(path, copy)).catch(() => {});
    }
    return file;
  }

  /** Keeps these too, one after another behind whatever the page is doing. One that fails is left for the next time. */
  async keep(paths: readonly string[]): Promise<void> {
    const store = await this.stores.open(this.own);
    for (const path of paths) {
      if (!this.files.has(path) || (await store.match(path, ANY))) continue;
      try {
        await store.put(path, await this.good(path, { priority: "low" }));
      } catch {
        // No connection, or no room: a game still plays, without this picture.
      }
    }
  }

  /** The next page comes from the server: the way out when a new version can't be installed. */
  async forgetPage(): Promise<void> {
    await (await this.stores.open(this.own)).delete(PAGE);
  }

  private async good(path: string, how?: RequestInit): Promise<Response> {
    const got = await this.fetch(path, how);
    if (!got.ok) throw new Error(`${path}: ${got.status}`);
    return got;
  }
}

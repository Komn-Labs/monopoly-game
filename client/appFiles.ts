/**
 * What makes the built website an app on the home screen (13.8), for vite.config.ts: the manifest, with the game's one name, and
 * the service worker (src/app/worker.ts) as `/sw.js`, with the list of the build's files written into it. Not in development,
 * where files change all the time, and not in the page packed inside our Android and iPhone apps, whose files are on the phone.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { GAME_NAME } from "./src/name.js";
import type { Build } from "./src/app/kept.js";

/** Model city's dark plum, as the page has it before its styles come (index.html). */
const DARK = "#120a1a";

export const MANIFEST = {
  id: "/",
  name: GAME_NAME,
  short_name: GAME_NAME,
  description: "A property-trading board game: roll, buy, build and trade with friends or computer players.",
  lang: "en",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: DARK,
  theme_color: DARK,
  categories: ["games"],
  icons: [
    { src: "/icons/app-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icons/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

interface Chunk {
  fileName: string;
  imports: readonly string[];
  viteMetadata?: { importedCss: ReadonlySet<string> };
}

/** The letters only Crownmere is written in: a phone always shows Model city, so it never needs them. A computer keeps them once it has used them. */
const ONE_THEMES_LETTERS = /^\/assets\/(cinzel|cormorant-garamond)-/;

/**
 * What no page opens without: the script the page starts with all it imports at once, their styles, and the letters. Not a part
 * that is fetched only when it is needed (the admin page, or what only our Android and iPhone apps use): no player downloads that.
 */
export function shellOf(entry: Chunk, chunk: (name: string) => Chunk | undefined, assets: readonly string[]): string[] {
  const found = new Set<string>();
  const add = (part: Chunk | undefined): void => {
    if (!part || found.has(`/${part.fileName}`)) return;
    found.add(`/${part.fileName}`);
    part.viteMetadata?.importedCss.forEach((name) => found.add(`/${name}`));
    part.imports.forEach((name) => add(chunk(name)));
  };
  add(entry);
  return [...found, ...assets.filter((path) => path.endsWith(".woff2") && !ONE_THEMES_LETTERS.test(path))].sort();
}

/** The build's name, another one when anything of it changed. `rules` is client/public/_headers: the kept page keeps the rules it came with, so new rules alone are a new version too. */
export const nameOf = (parts: { assets: readonly string[]; page: string; worker: string; rules: string }): string =>
  createHash("sha256").update(JSON.stringify([parts.assets, parts.page, parts.worker, parts.rules])).digest("hex").slice(0, 12);

export function appFiles(): Plugin {
  return {
    name: "app-files",
    apply: "build",
    enforce: "post",
    config: () => ({
      build: {
        rolldownOptions: {
          input: { index: "index.html", sw: "src/app/worker.ts" },
          output: { entryFileNames: (chunk: { name: string }) => (chunk.name === "sw" ? "sw.js" : "assets/[name]-[hash].js") },
        },
      },
    }),
    transformIndexHtml: () => [
      { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" },
      { tag: "link", attrs: { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" }, injectTo: "head" },
      // The bar with the clock and the battery: dark, its signs white, and nothing of ours under it.
      { tag: "meta", attrs: { name: "theme-color", content: DARK }, injectTo: "head" },
      { tag: "meta", attrs: { name: "apple-mobile-web-app-status-bar-style", content: "black" }, injectTo: "head" },
      { tag: "meta", attrs: { name: "apple-mobile-web-app-title", content: GAME_NAME }, injectTo: "head" },
      { tag: "meta", attrs: { name: "mobile-web-app-capable", content: "yes" }, injectTo: "head" },
    ],
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const worker = bundle["sw.js"];
        const page = bundle["index.html"];
        const entry = Object.values(bundle).find((file) => file.type === "chunk" && file.isEntry && file.fileName !== "sw.js");
        if (worker?.type !== "chunk" || page?.type !== "asset" || entry?.type !== "chunk") this.error("the build has no page or no service worker");
        if (worker.imports.length > 0) this.error(`the service worker shares ${worker.imports.join(", ")} with the page: it must be one file`);
        const assets = Object.keys(bundle).filter((name) => name.startsWith("assets/") && !name.endsWith(".map")).map((name) => `/${name}`).sort();
        const build: Build = {
          name: nameOf({ assets, page: String(page.source), worker: worker.code, rules: readFileSync(new URL("./public/_headers", import.meta.url), "utf8") }),
          entry: `/${entry.fileName}`,
          shell: shellOf(entry, (name) => {
            const file = bundle[name];
            return file?.type === "chunk" ? file : undefined;
          }, assets),
          // Not the manifest and the icons: their names stay the same when they change, and the browser keeps them itself.
          files: assets,
        };
        if (!worker.code.includes("__BUILD__")) this.error("the service worker has no place for the list of files");
        worker.code = worker.code.replaceAll("__BUILD__", () => JSON.stringify(build));
        this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: JSON.stringify(MANIFEST) });
      },
    },
  };
}

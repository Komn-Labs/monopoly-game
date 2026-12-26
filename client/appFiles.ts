/**
 * What makes the built website an app on the home screen (13.8), for vite.config.ts: the manifest, with the game's one name, and
 * the service worker (src/app/worker.ts) as `/sw.js`, with the list of the build's files written into it. Not in development,
 * where files change all the time, and not in the page packed inside our Android and iPhone apps, whose files are on the phone.
 */
import { createHash } from "node:crypto";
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
/** Files of client/public/ that the game asks for by their plain names. */
const PLAIN = ["/favicon.svg", "/manifest.webmanifest", "/icons/apple-touch-icon.png", ...MANIFEST.icons.map(({ src }) => src)];

/** The page, its script, styles and letters: what no page opens without. */
const isShell = (path: string): boolean => /\.(js|css|woff2)$/.test(path);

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
        if (worker?.type !== "chunk" || page?.type !== "asset" || !entry) this.error("the build has no page or no service worker");
        if (worker.imports.length > 0) this.error(`the service worker shares ${worker.imports.join(", ")} with the page: it must be one file`);
        const assets = Object.keys(bundle).filter((name) => name.startsWith("assets/") && !name.endsWith(".map")).map((name) => `/${name}`).sort();
        const build: Build = {
          name: createHash("sha256").update(assets.join("\n")).update(String(page.source)).update(JSON.stringify(MANIFEST)).update(worker.code).digest("hex").slice(0, 12),
          entry: `/${entry.fileName}`,
          shell: assets.filter(isShell),
          files: [...assets, ...PLAIN],
        };
        if (!worker.code.includes("__BUILD__")) this.error("the service worker has no place for the list of files");
        worker.code = worker.code.replaceAll("__BUILD__", () => JSON.stringify(build));
        this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: JSON.stringify(MANIFEST) });
      },
    },
  };
}

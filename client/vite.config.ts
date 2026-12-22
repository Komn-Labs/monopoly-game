import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { gameVersion } from "../scripts/gameVersion.js";

/**
 * The page's public address, for search engines and link previews: the canonical
 * links, `og:url`, the sitemap and robots.txt. Set `SITE_URL` in the host's build
 * settings when the game moves to its own domain (README, "Search engines").
 */
const SITE_URL = (process.env.SITE_URL ?? "https://monopoly-game-9ht.pages.dev").replace(/\/+$/, "");

/** The pages a search engine should list: the game and its rules. Room links are the game's page. */
const PUBLIC_PAGES = ["/", "/how-to-play/"];

/** Fills in `%SITE_URL%` in every page, and writes robots.txt and sitemap.xml into the build. */
function searchEngines(): Plugin {
  return {
    name: "search-engines",
    transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", SITE_URL),
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "robots.txt",
        source: `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
      });
      const urls = PUBLIC_PAGES.map((page) => `  <url><loc>${SITE_URL}${page}</loc></url>`).join("\n");
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  plugins: [react(), searchEngines()],
  // A built page knows its game version, so a server with other rules asks it to reload
  // (scripts/gameVersion.ts). The dev server doesn't: shared/ changes while it runs.
  define: command === "build" ? { __GAME_VERSION__: JSON.stringify(gameVersion()) } : {},
  build: {
    rolldownOptions: {
      // The game, and the rules page (plain HTML, no scripts), served at /how-to-play/.
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        howToPlay: fileURLToPath(new URL("how-to-play/index.html", import.meta.url)),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Forward Socket.IO traffic (including websockets) to the game server.
      "/socket.io": {
        // The browser check (`npm run check:browser`) starts its own server on another port.
        target: process.env.GAME_SERVER_URL ?? "http://localhost:3001",
        ws: true,
      },
    },
  },
}));

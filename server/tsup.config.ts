import { defineConfig } from "tsup";
import { gameVersion } from "../scripts/gameVersion.js";

export default defineConfig({
  entry: ["src/worker.ts"],
  format: ["esm"],
  // Cloudflare's Workers have the parts of Node we use (node:crypto, Buffer).
  platform: "node",
  target: "es2022",
  clean: true,
  // @game/shared is TypeScript source, so bundle it into the server output.
  noExternal: ["@game/shared"],
  // Pages built from other rules are asked to reload (see scripts/gameVersion.ts).
  define: { __GAME_VERSION__: JSON.stringify(gameVersion()) },
});

import { defineConfig } from "tsup";
import { gameVersion } from "../scripts/gameVersion.js";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node20",
  clean: true,
  // @game/shared is TypeScript source, so bundle it into the server output.
  noExternal: ["@game/shared"],
  // Pages built from other rules are asked to reload (see scripts/gameVersion.ts).
  define: { __GAME_VERSION__: JSON.stringify(gameVersion()) },
});

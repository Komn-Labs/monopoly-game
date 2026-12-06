import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node20",
  clean: true,
  // @game/shared is TypeScript source, so bundle it into the server output.
  noExternal: ["@game/shared"],
});

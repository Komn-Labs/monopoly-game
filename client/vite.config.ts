import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { linkPreview } from "./src/linkPreview/linkPreview.js";
import { GAME_NAME } from "./src/name.js";
import { appFiles } from "./appFiles.js";
import { gameVersion } from "../scripts/gameVersion.js";

export default defineConfig(({ command, mode }) => ({
  plugins: [react(), linkPreview(), ...(mode === "app" ? [] : [appFiles()]), { name: "game-name", transformIndexHtml: (page) => page.replaceAll("%GAME_NAME%", GAME_NAME) }],
  // A built page knows its game version, so a server with other rules asks it to reload
  // (scripts/gameVersion.ts). The dev server doesn't: shared/ changes while it runs.
  define: command === "build" ? { __GAME_VERSION__: JSON.stringify(gameVersion()) } : {},
  server: {
    port: 5173,
    proxy: {
      // The live connection goes to the game server (`npm run dev` in server/).
      "/socket": { target: "http://localhost:3001", ws: true },
      "/admin/api": "http://localhost:3001",
    },
  },
}));

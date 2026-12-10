import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { gameVersion } from "../scripts/gameVersion.js";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // A built page knows its game version, so a server with other rules asks it to reload
  // (scripts/gameVersion.ts). The dev server doesn't: shared/ changes while it runs.
  define: command === "build" ? { __GAME_VERSION__: JSON.stringify(gameVersion()) } : {},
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

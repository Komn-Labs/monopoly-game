import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Forward Socket.IO traffic (including websockets) to the game server.
      "/socket.io": {
        target: "http://localhost:3001",
        ws: true,
      },
    },
  },
});
